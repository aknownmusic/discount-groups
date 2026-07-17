from odoo import api, models


class ProductPackaging(models.Model):
    _inherit = "product.packaging"

    @api.model
    def _load_pos_data_domain(self, data):
        product_data = (data or {}).get("product.product", {}).get("data", [])
        product_ids = [record["id"] for record in product_data if record.get("id")]
        # POS must load all packagings for loaded products, even when they do not have a barcode.
        return [("product_id", "in", product_ids)] if product_ids else [("id", "=", 0)]

    @api.model
    def _load_pos_data_fields(self, config_id):
        fields_list = super()._load_pos_data_fields(config_id)
        if "package_type_id" not in fields_list:
            fields_list.append("package_type_id")
        return fields_list
