from odoo import models
from odoo.osv import expression


class ProductPricelist(models.Model):
    _inherit = "product.pricelist"

    def _get_applicable_rules_domain(self, products, date, **kwargs):
        domain = super()._get_applicable_rules_domain(products, date, **kwargs)
        discount_group_ids = products.discount_group_id.ids
        return expression.AND([
            domain,
            [
                "|",
                ("discount_group_id", "=", False),
                ("discount_group_id", "in", discount_group_ids),
            ],
        ])

    def _get_applicable_rules(self, products, date, **kwargs):
        rules = super()._get_applicable_rules(products, date, **kwargs)
        return rules.sorted(key=lambda rule: rule._get_discount_group_sort_key())
