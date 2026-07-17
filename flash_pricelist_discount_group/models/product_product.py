from odoo import api, fields, models


class ProductProduct(models.Model):
    _inherit = "product.product"

    discount_group_id = fields.Many2one(
        comodel_name="product.discount.group",
        related="product_tmpl_id.discount_group_id",
        readonly=False,
        store=True,
        string="Discount Group",
        index=True,
    )

    @api.model
    def _load_pos_data_fields(self, config_id):
        fields_list = super()._load_pos_data_fields(config_id)
        if "discount_group_id" not in fields_list:
            fields_list.append("discount_group_id")
        return fields_list
