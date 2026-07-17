from odoo import _, api, fields, models
from odoo.exceptions import ValidationError


class ProductPricelistItem(models.Model):
    _inherit = "product.pricelist.item"

    discount_group_id = fields.Many2one(
        comodel_name="product.discount.group",
        string="Discount Group",
        ondelete="cascade",
        help="Apply this pricelist rule to products belonging to this discount group.",
    )
    package_type_id = fields.Many2one(
        comodel_name="stock.package.type",
        string="Package Type",
        ondelete="cascade",
        index=True,
        help="Apply this pricelist rule only when the sold quantity matches a packaging of this package type.",
    )
    applied_on = fields.Selection(
        selection_add=[("4_discount_group", "Discount Group")],
        ondelete={"4_discount_group": "set default"},
    )
    display_applied_on = fields.Selection(
        selection_add=[("3_discount_group", "Discount Group")],
        ondelete={"3_discount_group": "set default"},
    )

    @api.depends(
        "applied_on",
        "categ_id",
        "product_tmpl_id",
        "product_id",
        "discount_group_id",
        "package_type_id",
    )
    def _compute_name(self):
        super()._compute_name()
        for item in self.filtered(lambda rule: rule.applied_on == "4_discount_group" and rule.discount_group_id):
            name_parts = [_("Discount Group: %s", item.discount_group_id.display_name)]
            if item.package_type_id:
                name_parts.append(_("Package Type: %s", item.package_type_id.display_name))
            item.name = " / ".join(name_parts)

    @api.constrains("product_id", "product_tmpl_id", "categ_id", "discount_group_id", "applied_on")
    def _check_product_consistency(self):
        super()._check_product_consistency()
        for item in self:
            if item.applied_on == "4_discount_group" and not item.discount_group_id:
                raise ValidationError(_("Please specify the discount group for which this rule should be applied"))

    @api.onchange("display_applied_on")
    def _onchange_display_applied_on(self):
        super()._onchange_display_applied_on()
        for item in self.filtered(lambda rule: rule.display_applied_on == "3_discount_group"):
            item.update({
                "applied_on": "4_discount_group",
                "product_id": False,
                "product_tmpl_id": False,
                "categ_id": False,
                "product_uom": False,
            })

    @api.onchange("product_id", "product_tmpl_id", "categ_id", "discount_group_id")
    def _onchange_rule_content(self):
        super()._onchange_rule_content()
        if self.env.context.get("default_applied_on", False):
            return
        discount_group_rules = self.filtered("discount_group_id")
        discount_group_rules.update({
            "applied_on": "4_discount_group",
            "display_applied_on": "3_discount_group",
            "product_id": False,
            "product_tmpl_id": False,
            "categ_id": False,
            "product_uom": False,
        })

    def _prepare_discount_group_values(self, values):
        values = dict(values)
        if (
            values.get("discount_group_id")
            and not any(values.get(field_name) for field_name in ("product_id", "product_tmpl_id", "categ_id"))
            and not values.get("applied_on")
        ):
            values["applied_on"] = "4_discount_group"
        if values.get("display_applied_on") == "3_discount_group":
            values["applied_on"] = "4_discount_group"
        if values.get("applied_on") == "4_discount_group":
            values.update({
                "display_applied_on": "3_discount_group",
                "product_id": False,
                "product_tmpl_id": False,
                "categ_id": False,
            })
        elif values.get("applied_on"):
            values.setdefault("discount_group_id", False)
        return values

    @api.model_create_multi
    def create(self, vals_list):
        vals_list = [self._prepare_discount_group_values(values) for values in vals_list]
        return super().create(vals_list)

    def write(self, values):
        return super().write(self._prepare_discount_group_values(values))

    def _is_applicable_for(self, product, qty_in_product_uom):
        res = super()._is_applicable_for(product, qty_in_product_uom)
        if not res or self.applied_on != "4_discount_group":
            return res
        if product.discount_group_id != self.discount_group_id:
            return False
        if self.package_type_id:
            packaging = product.packaging_ids._find_suitable_product_packaging(
                qty_in_product_uom, product.uom_id
            )
            if packaging.package_type_id != self.package_type_id:
                return False
        return True

    def _get_discount_group_sort_key(self):
        self.ensure_one()
        priority_map = {
            "0_product_variant": 0,
            "1_product": 1,
            "4_discount_group": 2,
            "2_product_category": 3,
            "3_global": 4,
        }
        return (
            priority_map.get(self.applied_on, 99),
            -self.min_quantity,
            -(1 if self.package_type_id else 0),
            -(self.product_id.id or 0),
            -(self.product_tmpl_id.id or 0),
            -(self.discount_group_id.id or 0),
            -(self.categ_id.id or 0),
            -self.id,
        )

    @api.model
    def _load_pos_data_fields(self, config_id):
        fields_list = super()._load_pos_data_fields(config_id)
        if "name" not in fields_list:
            fields_list.append("name")
        if "discount_group_id" not in fields_list:
            fields_list.append("discount_group_id")
        if "package_type_id" not in fields_list:
            fields_list.append("package_type_id")
        return fields_list
