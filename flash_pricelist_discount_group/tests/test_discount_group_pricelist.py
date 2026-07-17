from odoo.fields import Command

from odoo.addons.product.tests.common import ProductCommon


class TestDiscountGroupPricelist(ProductCommon):

    @classmethod
    def setUpClass(cls):
        super().setUpClass()

        cls.discount_group_a = cls.env["product.discount.group"].create({
            "name": "Small Appliances",
            "code": "SA",
        })
        cls.discount_group_b = cls.env["product.discount.group"].create({
            "name": "Hair Care",
            "code": "HC",
        })
        cls.package_type_box = cls.env["stock.package.type"].create({
            "name": "DOOS",
        })

        cls.grouped_product = cls.env["product.product"].create({
            "name": "Grouped Product",
            "list_price": 100.0,
            "categ_id": cls.product_category.id,
            "discount_group_id": cls.discount_group_a.id,
        })
        cls.packaged_product = cls.env["product.product"].create({
            "name": "Packaged Product",
            "list_price": 100.0,
            "categ_id": cls.product_category.id,
            "discount_group_id": cls.discount_group_a.id,
        })
        cls.other_group_product = cls.env["product.product"].create({
            "name": "Other Group Product",
            "list_price": 100.0,
            "categ_id": cls.product_category.id,
            "discount_group_id": cls.discount_group_b.id,
        })

        cls.env["product.packaging"].create([
            {
                "name": "Packaged Product 15m",
                "product_id": cls.packaged_product.id,
                "qty": 15.0,
                "package_type_id": cls.package_type_box.id,
            },
            {
                "name": "Packaged Product 100m",
                "product_id": cls.packaged_product.id,
                "qty": 100.0,
                "package_type_id": cls.package_type_box.id,
            },
        ])

        cls.discount_group_pricelist = cls.env["product.pricelist"].create({
            "name": "Discount Group Pricelist",
            "item_ids": [
                Command.create({
                    "name": "Discount Group Rule",
                    "applied_on": "4_discount_group",
                    "discount_group_id": cls.discount_group_a.id,
                    "compute_price": "formula",
                    "base": "list_price",
                    "price_discount": 10,
                }),
                Command.create({
                    "name": "Package Type Rule",
                    "applied_on": "4_discount_group",
                    "discount_group_id": cls.discount_group_a.id,
                    "package_type_id": cls.package_type_box.id,
                    "compute_price": "formula",
                    "base": "list_price",
                    "price_discount": 25,
                }),
                Command.create({
                    "name": "Category Rule",
                    "applied_on": "2_product_category",
                    "categ_id": cls.product_category.id,
                    "compute_price": "formula",
                    "base": "list_price",
                    "price_discount": 5,
                }),
                Command.create({
                    "name": "Product Rule",
                    "applied_on": "1_product",
                    "product_tmpl_id": cls.grouped_product.product_tmpl_id.id,
                    "compute_price": "fixed",
                    "fixed_price": 80,
                }),
            ],
        })

    def test_discount_group_rule_applies_to_matching_products(self):
        price = self.discount_group_pricelist._get_product_price(self.grouped_product, quantity=1.0)
        self.assertEqual(price, 80.0)

        other_price = self.discount_group_pricelist._get_product_price(self.other_group_product, quantity=1.0)
        self.assertEqual(other_price, 95.0)

    def test_package_type_rule_applies_to_matching_packaging_quantities(self):
        price_15 = self.discount_group_pricelist._get_product_price(self.packaged_product, quantity=15.0)
        self.assertEqual(price_15, 75.0)

        price_100 = self.discount_group_pricelist._get_product_price(self.packaged_product, quantity=100.0)
        self.assertEqual(price_100, 75.0)

        price_1 = self.discount_group_pricelist._get_product_price(self.packaged_product, quantity=1.0)
        self.assertEqual(price_1, 90.0)

    def test_discount_group_rule_beats_category_rule(self):
        product_without_product_rule = self.env["product.product"].create({
            "name": "Group Only Product",
            "list_price": 100.0,
            "categ_id": self.product_category.id,
            "discount_group_id": self.discount_group_a.id,
        })

        price = self.discount_group_pricelist._get_product_price(product_without_product_rule, quantity=1.0)
        self.assertEqual(price, 90.0)

    def test_discount_group_rule_is_returned_by_rule_lookup(self):
        product_without_product_rule = self.env["product.product"].create({
            "name": "Group Lookup Product",
            "list_price": 100.0,
            "categ_id": self.product_category.id,
            "discount_group_id": self.discount_group_a.id,
        })

        price, rule_id = self.discount_group_pricelist._get_product_price_rule(product_without_product_rule, quantity=1.0)
        self.assertEqual(price, 90.0)
        self.assertEqual(
            rule_id,
            self.discount_group_pricelist.item_ids.filtered(
                lambda item: item.applied_on == "4_discount_group" and not item.package_type_id
            ).id,
        )

    def test_package_type_rule_is_returned_by_rule_lookup(self):
        price, rule_id = self.discount_group_pricelist._get_product_price_rule(self.packaged_product, quantity=15.0)
        self.assertEqual(price, 75.0)
        self.assertEqual(
            rule_id,
            self.discount_group_pricelist.item_ids.filtered(
                lambda item: item.package_type_id == self.package_type_box
            ).id,
        )

    def test_pos_packaging_loader_includes_packagings_without_barcode(self):
        packaging_domain = self.env["product.packaging"]._load_pos_data_domain({
            "product.product": {
                "data": [{"id": self.packaged_product.id}],
            },
        })
        packaging = self.env["product.packaging"].search(packaging_domain)
        self.assertCountEqual(packaging.mapped("name"), ["Packaged Product 15m", "Packaged Product 100m"])
