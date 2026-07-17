/** @odoo-module **/

import { patch } from "@web/core/utils/patch";
import { roundPrecision } from "@web/core/utils/numbers";
import { _t } from "@web/core/l10n/translation";
import { ProductProduct } from "@point_of_sale/app/models/product_product";

const PACKAGING_DEBUG = Boolean(
    window?.location?.search?.includes("debug=1") ||
        window?.location?.search?.includes("debug=assets")
);

function getMany2OneId(value) {
    if (Array.isArray(value)) {
        return value[0] || false;
    }
    if (typeof value === "string" && /^\d+$/.test(value)) {
        return parseInt(value, 10);
    }
    return value?.id || (typeof value === "number" ? value : false);
}

function toRecordArray(value) {
    if (!value) {
        return [];
    }
    if (Array.isArray(value)) {
        return value;
    }
    if (typeof value[Symbol.iterator] === "function") {
        return [...value];
    }
    return [value];
}

function getPackagingProductId(packaging) {
    return getMany2OneId(packaging?.product_id) || getMany2OneId(packaging?.raw?.product_id);
}

function getPackagingTypeId(packaging) {
    return (
        getMany2OneId(packaging?.package_type_id) || getMany2OneId(packaging?.raw?.package_type_id)
    );
}

function getPackagingTypeName(packaging) {
    return (
        packaging?.package_type_id?.display_name ||
        packaging?.package_type_id?.name ||
        packaging?.raw?.package_type_id?.display_name ||
        packaging?.raw?.package_type_id?.name ||
        packaging?.name ||
        packaging?.raw?.name ||
        ""
    );
}

function getRulePackageTypeKey(rule) {
    const packageTypeId = getPackagingTypeId(rule?.package_type_id);
    if (packageTypeId) {
        return { id: packageTypeId, name: getPackagingTypeName(rule?.package_type_id) };
    }

    const ruleName = (
        rule?.display_name ||
        rule?.name ||
        rule?.raw?.display_name ||
        rule?.raw?.name ||
        ""
    ).trim();
    if (!ruleName.includes("/")) {
        return false;
    }

    const packageSegment = ruleName.split("/").pop()?.trim() || "";
    const separatorIndex = packageSegment.indexOf(":");
    if (separatorIndex === -1) {
        return false;
    }

    const packageTypeName = packageSegment.slice(separatorIndex + 1).trim();
    if (!packageTypeName) {
        return false;
    }

    return { id: false, name: packageTypeName.toLowerCase() };
}

function ruleMatchesPackaging(rule, packaging) {
    const rulePackageType = getRulePackageTypeKey(rule);
    if (!rulePackageType) {
        return false;
    }

    const packagingPackageType = getPackagingTypeKey(packaging);
    if (!packagingPackageType) {
        return false;
    }

    if (rulePackageType.id && packagingPackageType.id) {
        return rulePackageType.id === packagingPackageType.id;
    }

    return rulePackageType.name === packagingPackageType.name;
}

function getPackagingTypeKey(packaging) {
    const packageTypeId = getPackagingTypeId(packaging);
    const packageTypeName = getPackagingTypeName(packaging).trim();
    if (!packageTypeId && !packageTypeName) {
        return false;
    }

    return {
        id: packageTypeId,
        name: packageTypeName.toLowerCase(),
    };
}

function getRulePriorityKey(rule) {
    const appliedOnPriority = rule.product_id
        ? 0
        : rule.product_tmpl_id
        ? 1
        : rule.discount_group_id
        ? 2
        : rule.categ_id
        ? 3
        : 4;
    return [
        appliedOnPriority,
        -(rule.min_quantity || 0),
        -(rule.package_type_id ? 1 : 0),
        -(getMany2OneId(rule.product_id) || 0),
        -(getMany2OneId(rule.product_tmpl_id) || 0),
        -(getMany2OneId(rule.discount_group_id) || 0),
        -(getMany2OneId(rule.categ_id) || 0),
        -(rule.id || 0),
    ];
}

function compareRulePriority(ruleA, ruleB) {
    const keyA = getRulePriorityKey(ruleA);
    const keyB = getRulePriorityKey(ruleB);
    for (let i = 0; i < keyA.length; i++) {
        if (keyA[i] !== keyB[i]) {
            return keyA[i] < keyB[i] ? -1 : 1;
        }
    }
    return 0;
}

function debugLog(...args) {
    if (PACKAGING_DEBUG) {
        console.log("[flash_pricelist_discount_group]", ...args);
    }
}

function getProductPackagings(product) {
    const directPackagings = product?.packaging_ids || product?.["<-product.packaging.product_id"];
    const directRecords = toRecordArray(directPackagings).filter(Boolean);
    if (directRecords.length) {
        debugLog("packagings from direct relation", {
            productId: product?.id,
            count: directRecords.length,
            packagings: directRecords.map((packaging) => ({
                id: packaging.id,
                name: packaging.name,
                qty: packaging.qty,
                packageTypeId: getPackagingTypeId(packaging),
            })),
        });
        return directRecords;
    }

    const productId = Number(product?.id || product?.raw?.id || 0);
    if (!productId || !product?.models?.["product.packaging"]) {
        debugLog("packagings missing on product", {
            productId,
            hasPackagingModel: Boolean(product?.models?.["product.packaging"]),
        });
        return [];
    }

    const packagings = product.models["product.packaging"]
        .getAll()
        .filter((packaging) => Number(getPackagingProductId(packaging) || 0) === productId);
    debugLog("packagings from global search", {
        productId,
        count: packagings.length,
        packagings: packagings.map((packaging) => ({
            id: packaging.id,
            name: packaging.name,
            qty: packaging.qty,
            productId: getPackagingProductId(packaging),
            packageTypeId: getPackagingTypeId(packaging),
        })),
    });
    return packagings;
}

function findSuitablePackaging(product, quantity) {
    const saleQuantity = Number(quantity) || 0;
    const packagings = getProductPackagings(product).slice().sort((a, b) => (b.qty || 0) - (a.qty || 0));
    const rounding = Number(product.uom_id?.rounding) || 1;

    for (const candidate of packagings) {
        const packagingQty = Number(candidate.qty) || 0;
        if (!packagingQty || saleQuantity < packagingQty) {
            continue;
        }

        const roundedQty = Math.round(saleQuantity / packagingQty) * packagingQty;
        if (Math.abs(roundedQty - saleQuantity) <= rounding / 2) {
            debugLog("selected packaging", {
                productId: product?.id,
                quantity: saleQuantity,
                packaging: {
                    id: candidate.id,
                    name: candidate.name,
                    qty: candidate.qty,
                    packageTypeId: getPackagingTypeId(candidate),
                },
            });
            return candidate;
        }
    }

    debugLog("no packaging match", {
        productId: product?.id,
        quantity: saleQuantity,
        packagings: packagings.map((packaging) => ({
            id: packaging.id,
            name: packaging.name,
            qty: packaging.qty,
            packageTypeId: getPackagingTypeId(packaging),
        })),
    });
    return false;
}

function getPackagingAwarePricelistRule(pricelist, quantity, product) {
    const rules = !pricelist ? [] : product.cachedPricelistRules[pricelist?.id] || [];
    const saleQuantity = Number(quantity) || 0;
    const packaging = findSuitablePackaging(product, quantity);

    const applicableRules = rules.filter(
        (rule) => !rule.min_quantity || saleQuantity >= rule.min_quantity
    );
    const packageSpecificRules = packaging
        ? applicableRules.filter((rule) => ruleMatchesPackaging(rule, packaging))
        : [];
    if (packageSpecificRules.length) {
        const selectedRule = packageSpecificRules.sort(compareRulePriority)[0];
        debugLog("selected package rule", {
            productId: product?.id,
            quantity: saleQuantity,
            packaging: {
                id: packaging.id,
                name: packaging.name,
                qty: packaging.qty,
                packageTypeId: getPackagingTypeId(packaging),
            },
            selectedRule: {
                id: selectedRule.id,
                name: selectedRule.name,
                packageTypeId: getPackagingTypeId(selectedRule.package_type_id),
                computePrice: selectedRule.compute_price,
                percentPrice: selectedRule.percent_price,
                priceDiscount: selectedRule.price_discount,
                minQuantity: selectedRule.min_quantity,
            },
        });
        return selectedRule;
    }

    const genericRules = applicableRules.filter((rule) => !getRulePackageTypeKey(rule));
    const selectedRule = genericRules.sort(compareRulePriority)[0];
    debugLog("selected generic rule", {
        productId: product?.id,
        quantity: saleQuantity,
        selectedRule: selectedRule
            ? {
                  id: selectedRule.id,
                  name: selectedRule.name,
                  computePrice: selectedRule.compute_price,
                  percentPrice: selectedRule.percent_price,
                  priceDiscount: selectedRule.price_discount,
                  minQuantity: selectedRule.min_quantity,
              }
            : false,
    });
    return selectedRule;
}

patch(ProductProduct.prototype, {
    getSuitablePackaging(quantity) {
        return findSuitablePackaging(this, quantity);
    },

    getPackagingTypeId(quantity) {
        return getPackagingTypeId(this.getSuitablePackaging(quantity));
    },

    getPricelistRule(pricelist, quantity) {
        return getPackagingAwarePricelistRule(pricelist, quantity, this);
    },

    get_price(pricelist, quantity, price_extra = 0, recurring = false, list_price = false) {
        if (recurring && !pricelist) {
            alert(
                _t(
                    "An error occurred when loading product prices. " +
                        "Make sure all pricelists are available in the POS."
                )
            );
        }

        let price = (list_price || this.lst_price) + (price_extra || 0);
        const rule = getPackagingAwarePricelistRule(pricelist, quantity, this);
        if (!rule) {
            debugLog("get_price fallback", {
                productId: this?.id,
                quantity: Number(quantity) || 0,
                listPrice: list_price || this.lst_price,
                priceExtra: price_extra || 0,
                finalPrice: price,
            });
            return price;
        }

        if (rule.base === "pricelist") {
            if (rule.base_pricelist_id) {
                price = this.get_price(rule.base_pricelist_id, quantity, 0, true, list_price);
            }
        } else if (rule.base === "standard_price") {
            price = this.standard_price;
        }

        if (rule.compute_price === "fixed") {
            price = rule.fixed_price;
        } else if (rule.compute_price === "percentage") {
            price = price - price * (rule.percent_price / 100);
        } else {
            const price_limit = price;
            price -= price * (rule.price_discount / 100);
            if (rule.price_round) {
                price = roundPrecision(price, rule.price_round);
            }
            if (rule.price_surcharge) {
                price += rule.price_surcharge;
            }
            if (rule.price_min_margin) {
                price = Math.max(price, price_limit + rule.price_min_margin);
            }
            if (rule.price_max_margin) {
                price = Math.min(price, price_limit + rule.price_max_margin);
            }
        }

        debugLog("get_price result", {
            productId: this?.id,
            quantity: Number(quantity) || 0,
            listPrice: list_price || this.lst_price,
            priceExtra: price_extra || 0,
            rule: {
                id: rule.id,
                name: rule.name,
                packageTypeId: getPackagingTypeId(rule.package_type_id),
                computePrice: rule.compute_price,
                percentPrice: rule.percent_price,
                priceDiscount: rule.price_discount,
                base: rule.base,
                minQuantity: rule.min_quantity,
            },
            finalPrice: price,
        });
        return price;
    },
});
