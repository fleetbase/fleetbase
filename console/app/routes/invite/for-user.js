import Route from '@ember/routing/route';
import { inject as service } from '@ember/service';

export default class InviteForUserRoute extends Route {
    @service store;
    @service fetch;

    async model({ public_id }) {
        const [brand, invitation] = await Promise.all([this.store.findRecord('brand', 1), this.loadInvitation(public_id)]);

        return { brand, ...invitation };
    }

    /**
     * Who invited the reader, and to what. A server without this answer still takes the code.
     *
     * @return {Promise<{ invitation: Object|null, hasEnded: Boolean }>}
     */
    async loadInvitation(id) {
        try {
            return { invitation: await this.fetch.get(`users/company-invite/${encodeURIComponent(id)}`, {}, { rawError: true }), hasEnded: false };
        } catch (error) {
            return { invitation: null, hasEnded: error?.code === 'invitation_not_found' };
        }
    }
}
