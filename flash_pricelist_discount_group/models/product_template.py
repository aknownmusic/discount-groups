from odoo import fields, models


class ProductTemplate(models.Model):
    _inherit = "product.template"

    discount_group_id = fields.Many2one(
        comodel_name="product.discount.group",
        string="Discount Group",
        index=True,
        help="Use discount groups to target pricelist discounts across multiple products.",
    )
