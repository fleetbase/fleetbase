import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { next } from '@ember/runloop';
import { task } from 'ember-concurrency';

/**
 * `Admin::Flow` — a moderation action as one dialog (FO1–FO4, FU1–FU8, MR1):
 * Details → Preview → Confirm, then the result in place.
 *
 * Blocks: `<:details>`, `<:preview>`, `<:result as |result|>`; each step shows
 * only when its block is given. Confirm is built in: `@phrase` asks for the
 * phrase typed (the organization or user name), `@twoFa` (default true) for
 * the admin's own code, traded for a token that `@onSubmit(token)` sends.
 *
 * `@onSubmit` returns the result the `<:result>` block shows; a throw stays on
 * Confirm with its message. `@canContinue` gates Details. `@tone` is critical
 * for destructive actions, `@icon` heads the dialog.
 */
export default class AdminFlowComponent extends Component {
    @service adminConfirm;
    @tracked index = 0;
    @tracked typed = '';
    @tracked code = '';
    @tracked error = null;
    @tracked result = null;

    constructor() {
        super(...arguments);
        // A flow that opens on Confirm asks for the admin's code at once (email and SMS methods send one);
        // after the render, so the challenge's state is not changed while it is being read.
        if (this.step === 'confirm' && this.twoFa) {
            next(() => this.adminConfirm.start());
        }
    }

    get steps() {
        const steps = [];
        if (this.args.hasDetails !== false) steps.push({ id: 'details', label: this.args.detailsLabel ?? 'Details' });
        if (this.args.hasPreview !== false) steps.push({ id: 'preview', label: 'Preview' });
        steps.push({ id: 'confirm', label: 'Confirm' });
        return steps.map((step, index) => ({ ...step, index, number: index + 1, isDone: index < this.index, isCurrent: index === this.index }));
    }

    get step() {
        return this.result ? 'result' : this.steps[this.index]?.id;
    }

    get twoFa() {
        return this.args.twoFa !== false;
    }

    get phraseMatches() {
        if (!this.args.phrase) {
            return true;
        }
        return this.typed.trim().toLowerCase() === String(this.args.phrase).trim().toLowerCase();
    }

    get codeReady() {
        return !this.twoFa || this.code.replace(/\s+/g, '').length >= 6;
    }

    get canSubmit() {
        return this.phraseMatches && this.codeReady && !this.adminConfirm.challenge?.error && !this.submit.isRunning;
    }

    /** Details waits on `@canContinue`; Preview always continues. */
    get canContinue() {
        return this.step !== 'details' || this.args.canContinue !== false;
    }

    get isLast() {
        return this.step === 'confirm';
    }

    @action next() {
        if (!this.canContinue) {
            return;
        }
        this.index += 1;
        if (this.step === 'confirm' && this.twoFa) {
            this.adminConfirm.start();
        }
    }

    @action back() {
        this.error = null;
        this.index = Math.max(0, this.index - 1);
    }

    @action goTo(step) {
        if (step.index < this.index) {
            this.index = step.index;
        }
    }

    @action setTyped(event) {
        this.typed = event.target.value;
    }

    @action setCode(event) {
        this.code = event.target.value;
    }

    @action close() {
        this.args.onClose?.(this.result);
    }

    @action keydown(event) {
        if (event.key === 'Escape' && !this.submit.isRunning) {
            event.stopPropagation();
            this.close();
        }
    }

    @task *submit() {
        this.error = null;
        try {
            const token = this.twoFa ? yield this.adminConfirm.confirm(this.code) : null;
            this.result = (yield this.args.onSubmit?.(token)) ?? {};
        } catch (error) {
            this.error = error?.message ?? error?.errors?.[0] ?? 'This could not be done.';
        }
    }
}
