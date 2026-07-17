from odoo import api, fields, models


class ProductDiscountGroup(models.Model):
    _name = "product.discount.group"
    _description = "Product Discount Group"
    _order = "sequence, name, id"
    _rec_names_search = ["name", "code"]

    name = fields.Char(required=True)
    code = fields.Char(index=True)
    sequence = fields.Integer(default=10)
    active = fields.Boolean(default=True)
    product_tmpl_ids = fields.One2many("product.template", "discount_group_id")
    product_count = fields.Integer(compute="_compute_product_count")

    @api.depends("product_tmpl_ids")
    def _compute_product_count(self):
        for group in self:
            group.product_count = len(group.product_tmpl_ids)

    @api.depends("name", "code")
    def _compute_display_name(self):
        for group in self:
            if group.code:
                group.display_name = f"{group.name} ({group.code})"
            else:
                group.display_name = group.name
