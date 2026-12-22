import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';

/**
 * `Admin::Search` — the System admin window's search (SH1). It reaches pages,
 * their sections and single settings (the `settings` a page registers), each
 * with its path; Enter opens the page on that section. "/" focuses it from
 * anywhere in the admin that is not a text field.
 */
export default class AdminSearchComponent extends Component {
    @service adminNavigation;
    @tracked query = '';
    // Set by onInput before the results that read it show.
    @tracked activeIndex;
    @tracked focused = false;
    #input = null;

    constructor() {
        super(...arguments);
        document.addEventListener('keydown', this.onDocumentKeydown);
    }

    willDestroy() {
        super.willDestroy(...arguments);
        document.removeEventListener('keydown', this.onDocumentKeydown);
    }

    get results() {
        return this.adminNavigation.search(this.query).slice(0, 8);
    }

    get isOpen() {
        return this.focused && this.query.trim().length > 0;
    }

    @action registerInput(element) {
        this.#input = element;
    }

    @action onDocumentKeydown(event) {
        if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) {
            return;
        }
        const target = event.target;
        if (target?.closest?.('input, textarea, select, [contenteditable="true"]')) {
            return;
        }
        event.preventDefault();
        this.#input?.focus();
    }

    @action onInput(event) {
        this.query = event.target.value;
        this.activeIndex = 0;
    }

    @action onFocus() {
        this.focused = true;
    }

    @action onFocusOut(event) {
        if (!event.currentTarget.contains(event.relatedTarget)) {
            this.focused = false;
        }
    }

    @action keepFocus(event) {
        event.preventDefault();
    }

    @action onKeydown(event) {
        const count = this.results.length;
        if (event.key === 'ArrowDown' && count) {
            event.preventDefault();
            this.activeIndex = (this.activeIndex + 1) % count;
        } else if (event.key === 'ArrowUp' && count) {
            event.preventDefault();
            this.activeIndex = (this.activeIndex - 1 + count) % count;
        } else if (event.key === 'Enter' && count) {
            event.preventDefault();
            this.choose(this.results[this.activeIndex]);
        } else if (event.key === 'Escape') {
            this.close();
            this.#input?.blur();
        }
    }

    @action choose(result) {
        const query = result.section ? { section: result.section } : {};
        this.adminNavigation.open(result.page, query);
        this.close();
    }

    @action close() {
        this.query = '';
        this.focused = false;
        this.activeIndex = 0;
    }
}
