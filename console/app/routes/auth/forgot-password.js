import Route from '@ember/routing/route';
import { action } from '@ember/object';
import removeBootLoader from '../../utils/remove-boot-loader';

export default class AuthForgotPasswordRoute extends Route {
    queryParams = {
        email: {
            refreshModel: false,
        },
    };

    @action activate() {
        removeBootLoader();
    }

    /** Coming back starts over: a link sent to one address says nothing about the next. */
    resetController(controller, isExiting) {
        if (isExiting) {
            controller.waitToResend.cancelAll();
            controller.isSent = false;
            controller.canResend = false;
            controller.error = null;
        }
    }
}
