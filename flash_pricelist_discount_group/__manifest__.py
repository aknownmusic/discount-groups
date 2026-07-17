{
    "name": "Flash Pricelist Discount Groups",
    "summary": "Add discount groups to products and pricelist rules",
    "version": "18.0.1.0.0",
    "license": "LGPL-3",
    "author": "Flash Elektro",
    "depends": ["sale", "stock", "point_of_sale"],
    "data": [
        "security/ir.model.access.csv",
        "views/product_discount_group_views.xml",
        "views/product_template_views.xml",
        "views/product_packaging_views.xml",
        "views/product_pricelist_item_views.xml",
    ],
    "assets": {
        "point_of_sale._assets_pos": [
            "flash_pricelist_discount_group/static/src/js/pos_default_partnerless_pricelist.js",
            "flash_pricelist_discount_group/static/src/js/pos_pricelist_discount_group.js",
            "flash_pricelist_discount_group/static/src/js/pos_packaging_pricelist.js",
        ],
    },
    "installable": True,
    "application": False,
}
