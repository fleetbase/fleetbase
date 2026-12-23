import ConfigurePlatformApiTokenComponent from '../configure/platform-api-token';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { task } from 'ember-concurrency';
import { format as formatDate } from 'date-fns';

/**
 * Security › API access › Platform API token (SA2): one row with its state,
 * Rotate… and Revoke. Rotating is a two-step dialog: confirm, then the new
 * token shown once with Copy and an "I have copied it" check before Done.
 * Keeps `Configure::PlatformApiToken`'s endpoints (this extends it).
 */
export default class AdminPlatformTokenComponent extends ConfigurePlatformApiTokenComponent {
    @service adminCapabilities;

    /** null, "confirm" or "copy". */
    @tracked step = null;
    // Set by openRotate before the copy step that reads it shows.
    @tracked copied;
    @tracked revealed = false;

    get hasAudit() {
        return this.adminCapabilities.has('audit_log');
    }

    get maskedToken() {
        const token = this.token ?? '';
        if (this.revealed || token.length < 16) {
            return token;
        }
        return `${token.slice(0, 13)}${'•'.repeat(22)}${token.slice(-4)}`;
    }

    /** "2 Dec 2026 15:44", as the rest of System admin writes it. */
    formatDate(value) {
        return value ? formatDate(new Date(value), 'd MMM yyyy HH:mm') : 'never';
    }

    @action openRotate() {
        this.copied = false;
        this.revealed = false;
        this.step = 'confirm';
    }

    @action closeDialog() {
        if (this.rotate.isRunning) {
            return;
        }
        this.step = null;
        this.token = null;
        this.copied = false;
    }

    @action keydown(event) {
        if (event.key === 'Escape' && this.step === 'confirm') {
            this.closeDialog();
        }
    }

    @action copyNewToken() {
        this.copyToken();
        this.copied = true;
    }

    @action toggleCopied(value) {
        this.copied = value;
    }

    @action toggleReveal() {
        this.revealed = !this.revealed;
    }

    /** Rotate (or generate the first token), then move to the copy step. */
    @task *rotate() {
        try {
            yield this.rotateToken.perform(this.isConfigured);
            this.step = 'copy';
        } catch (error) {
            this.notifications.serverError(error);
        }
    }
}
