import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { guidFor } from '@ember/object/internals';

const LENGTH = 6;

/**
 * `Auth::CodeForm` — six boxes for a code sent by email or text, which send themselves once
 * the last digit is in. A code that came with the link needs no typing: only the button shows.
 *
 * - `@code` the code so far
 * - `@onCode(code)` it changed
 * - `@onSubmit()` send it; may return a promise
 * - `@isRunning` it is being checked
 * - `@error` why it was refused: the boxes empty for another try
 * - `@text` the button
 */
export default class AuthCodeFormComponent extends Component {
    @tracked attempt = 0;
    errorId = `${guidFor(this)}-error`;
    #cameWithLink = String(this.args.code ?? '').length >= LENGTH;

    get code() {
        return this.args.code ?? '';
    }

    get hasError() {
        return Boolean(this.args.error);
    }

    get isFilledIn() {
        return this.#cameWithLink && this.attempt === 0;
    }

    get isComplete() {
        return String(this.code).length >= LENGTH;
    }

    @action change(code) {
        this.args.onCode(code);
    }

    @action complete(code) {
        this.args.onCode(code);
        return this.submit();
    }

    @action async submit(event) {
        event?.preventDefault?.();
        if (this.args.isRunning || !this.isComplete) {
            return;
        }

        await this.args.onSubmit();
        if (!this.isDestroying && this.args.error) {
            this.args.onCode('');
            this.attempt++;
        }
    }
}
