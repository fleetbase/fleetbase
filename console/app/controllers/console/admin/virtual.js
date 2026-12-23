import Controller from '@ember/controller';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';

const KIND_LABELS = { settings: 'Settings', report: 'Report', log: 'Log', records: 'Records' };

/**
 * Renders an admin panel item. A core page (`ownsPage`) draws its own
 * `Admin::Page`; an extension's page is headed here with its extension's name.
 * By default an extension page sits in the settings column. An item registered
 * with `overwriteWrapperClass: true` instead fills the page and manages its own
 * scrolling, using its `wrapperClass` (or a full-height flex column) as the
 * wrapper.
 *
 * `tab` and `section` let a link (or admin search) open a page on one of its
 * tabs or sections; `query` carries a search into a list page.
 */
export default class ConsoleAdminVirtualController extends Controller {
    static DEFAULT_WRAPPER_CLASS = 'max-w-3xl my-10 mx-auto';
    static FULL_BLEED_WRAPPER_CLASS = 'flex flex-col flex-1 min-h-0 min-w-0';

    @service adminNavigation;
    @tracked view;
    @tracked tab;
    @tracked section;
    @tracked query;
    queryParams = ['view', 'tab', 'section', 'query'];

    get isFullBleed() {
        return this.model?.overwriteWrapperClass === true;
    }

    get bodyClass() {
        return this.isFullBleed ? 'h-full' : 'overflow-y-scroll h-full';
    }

    get containerClass() {
        return 'container mx-auto h-screen';
    }

    get wrapperClass() {
        if (this.isFullBleed) {
            return this.model.wrapperClass || ConsoleAdminVirtualController.FULL_BLEED_WRAPPER_CLASS;
        }

        return [ConsoleAdminVirtualController.DEFAULT_WRAPPER_CLASS, this.model?.wrapperClass].filter(Boolean).join(' ');
    }

    /** "AI › Usage": an extension's page names its extension. */
    get pageTitle() {
        const extension = this.adminNavigation.openExtension;
        return extension ? `${extension.title} › ${this.model?.title}` : this.model?.title;
    }

    get pageDescription() {
        const extension = this.adminNavigation.openExtension;
        const kind = KIND_LABELS[this.model?.kind] ?? null;
        const owner = extension ? `registered by the ${extension.title} extension` : this.model?.description;
        return [kind, owner].filter(Boolean).join(' · ') || null;
    }

    /** Every page takes sections from extensions: console:admin:<group>:<page>. */
    get pageSlot() {
        const { slug, view } = this.model ?? {};
        return slug && view ? `console:admin:${slug}:${view}` : null;
    }

    @action setTab(tab) {
        this.tab = tab;
    }
}
