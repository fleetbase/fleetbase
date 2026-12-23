import Component from '@glimmer/component';
import { action } from '@ember/object';
import { guidFor } from '@ember/object/internals';

/**
 * `Admin::Page` — every System admin page (SH1): `@title`, `@description`,
 * `<:actions>`, optional `@tabs` (`[{ id, label, count? }]`, the current one
 * from `@tab`, changed with `@onTab`), the page itself, and the sections
 * extensions register into `@slot` (`console:admin:<group>:<page>`), each
 * given `@context`.
 */
export default class AdminPageComponent extends Component {
    headingId = `${guidFor(this)}-title`;

    get currentTab() {
        const tabs = this.args.tabs ?? [];
        const wanted = this.args.tab;
        return tabs.some((tab) => tab.id === wanted) ? wanted : tabs[0]?.id;
    }

    @action selectTab(id) {
        this.args.onTab?.(id);
    }
}
