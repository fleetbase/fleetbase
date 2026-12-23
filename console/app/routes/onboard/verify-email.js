import Route from '@ember/routing/route';
import { action } from '@ember/object';
import removeBootLoader from '../../utils/remove-boot-loader';

export default class OnboardVerifyEmailRoute extends Route {
    queryParams = {
        code: {
            refreshModel: false,
        },
        hello: {
            refreshModel: false,
        },
    };

    @action activate() {
        removeBootLoader();
    }
}
