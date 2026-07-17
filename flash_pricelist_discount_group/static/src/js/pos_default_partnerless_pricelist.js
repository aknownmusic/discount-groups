/** @odoo-module **/

import { patch } from "@web/core/utils/patch";
import { PosStore } from "@point_of_sale/app/store/pos_store";

function syncDefaultPricelistForPartnerlessOrder(pos, order) {
    const defaultPricelist = pos.config?.pricelist_id;

    if (!order || !defaultPricelist) {
        return;
    }

    if (!order.get_partner?.() && order.pricelist_id?.id !== defaultPricelist.id) {
        order.set_pricelist(defaultPricelist);
    }
}

patch(PosStore.prototype, {
    async afterProcessServerData() {
        await super.afterProcessServerData(...arguments);
        syncDefaultPricelistForPartnerlessOrder(this, this.get_order());
    },

    set_order(order, options) {
        super.set_order(order, options);
        syncDefaultPricelistForPartnerlessOrder(this, order);
    },
});
