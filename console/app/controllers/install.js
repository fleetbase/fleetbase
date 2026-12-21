import Controller from '@ember/controller';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import window from 'ember-window-mock';

export default class InstallController extends Controller {
    @service installation;

    runningLocallyDocsUrl = 'https://www.fleetbase.io/docs/platform/quickstart/running-locally';
    cloudDocsUrl = 'https://www.fleetbase.io/docs/platform/quickstart/deploy-in-cloud';

    get isRefreshing() {
        return this.installation.isRefreshing;
    }

    /** Opening the page again asks the server, and leaves for sign-in once it is set up. */
    @action checkAgain() {
        window.location.reload();
    }
}
