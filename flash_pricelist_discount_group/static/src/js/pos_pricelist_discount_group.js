/** @odoo-module **/

import { patch } from "@web/core/utils/patch";
import { deserializeDate } from "@web/core/l10n/dates";
import { PosStore } from "@point_of_sale/app/store/pos_store";

const { DateTime } = luxon;

function pushRule(target, key, item) {
    if (!target[key]) {
        target[key] = [];
    }
    target[key].push(item);
}

function buildApplicableRules(product, pricelistRules) {
    const applicableRules = {};
    const productTmplId = product.raw.product_tmpl_id;
    const discountGroupId = product.raw.discount_group_id;

    for (const pricelistId in pricelistRules) {
        applicableRules[pricelistId] = [];
        const rules = pricelistRules[pricelistId];

        if (rules.productItems[product.id]) {
            applicableRules[pricelistId].push(...rules.productItems[product.id]);
            if (!rules.productItems[product.id][0].min_quantity) {
                continue;
            }
        }

        if (rules.productTmlpItems[productTmplId]) {
            applicableRules[pricelistId].push(...rules.productTmlpItems[productTmplId]);
            if (!rules.productTmlpItems[productTmplId][0].min_quantity) {
                continue;
            }
        }

        if (discountGroupId && rules.discountGroupItems[discountGroupId]) {
            applicableRules[pricelistId].push(...rules.discountGroupItems[discountGroupId]);
            if (!rules.discountGroupItems[discountGroupId][0].min_quantity) {
                continue;
            }
        }

        for (const categoryId of product.parentCategories) {
            if (rules.categoryItems[categoryId]) {
                applicableRules[pricelistId].push(...rules.categoryItems[categoryId]);
                if (!rules.categoryItems[categoryId][0].min_quantity) {
                    break;
                }
            }
        }

        applicableRules[pricelistId].push(...rules.globalItems);
    }

    return applicableRules;
}

patch(PosStore.prototype, {
    computeProductPricelistCache(data) {
        const date = DateTime.now();
        const pricelistItems = this.models["product.pricelist.item"].getAll();
        let products = this.models["product.product"].getAll();

        if (data?.length) {
            const modelName = data[0].model.modelName;

            if (modelName === "product.product") {
                products = data;
            } else if (modelName === "product.pricelist.item") {
                const productTmplIds = new Set(
                    data.map((item) => item.raw.product_tmpl_id).filter(Boolean)
                );
                const productIds = new Set(data.map((item) => item.raw.product_id).filter(Boolean));
                const discountGroupIds = new Set(
                    data.map((item) => item.raw.discount_group_id).filter(Boolean)
                );
                const categoryIds = new Set(data.map((item) => item.raw.categ_id).filter(Boolean));
                const hasGlobalRule = data.some(
                    (item) =>
                        !item.raw.product_id &&
                        !item.raw.product_tmpl_id &&
                        !item.raw.discount_group_id &&
                        !item.raw.categ_id
                );

                if (!hasGlobalRule) {
                    products = products.filter(
                        (product) =>
                            productIds.has(product.id) ||
                            productTmplIds.has(product.raw.product_tmpl_id) ||
                            (product.raw.discount_group_id &&
                                discountGroupIds.has(product.raw.discount_group_id)) ||
                            product.parentCategories.some((categoryId) =>
                                categoryIds.has(categoryId)
                            )
                    );
                }
            }
        }

        const pricelistRules = {};

        for (const item of pricelistItems) {
            if (
                (item.date_start && deserializeDate(item.date_start) > date) ||
                (item.date_end && deserializeDate(item.date_end) < date)
            ) {
                continue;
            }

            const pricelistId = item.pricelist_id.id;
            if (!pricelistRules[pricelistId]) {
                pricelistRules[pricelistId] = {
                    productItems: {},
                    productTmlpItems: {},
                    discountGroupItems: {},
                    categoryItems: {},
                    globalItems: [],
                };
            }

            const productId = item.raw.product_id;
            if (productId) {
                pushRule(pricelistRules[pricelistId].productItems, productId, item);
                continue;
            }

            const productTmplId = item.raw.product_tmpl_id;
            if (productTmplId) {
                pushRule(pricelistRules[pricelistId].productTmlpItems, productTmplId, item);
                continue;
            }

            const discountGroupId = item.raw.discount_group_id;
            if (discountGroupId) {
                pushRule(pricelistRules[pricelistId].discountGroupItems, discountGroupId, item);
                continue;
            }

            const categId = item.raw.categ_id;
            if (categId) {
                pushRule(pricelistRules[pricelistId].categoryItems, categId, item);
            } else {
                pricelistRules[pricelistId].globalItems.push(item);
            }
        }

        for (const product of products) {
            product.cachedPricelistRules = buildApplicableRules(product, pricelistRules);
        }

        if (data?.length && data[0].model.modelName === "product.product") {
            this._loadMissingPricelistItems(products);
        }
    },
});
