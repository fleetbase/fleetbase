import Component from '@glimmer/component';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';

/**
 * The default onboarding flow's wrapper (B6): ember-ui's `Layout::OnboardShell`
 * around the current step, with a rail of the flow's steps.
 *
 * A step shows in the rail when it has a `title` or a `titleKey` (translated),
 * and a `description` or `descriptionKey`. Steps before the current one are
 * done; the rest are still to do. Extensions that add steps to a flow give them
 * titles the same way.
 */
export default class OnboardingShellComponent extends Component {
    @service intl;
    @service router;

    label(step, name) {
        const key = step[`${name}Key`];
        return key ? this.intl.t(key) : (step[name] ?? null);
    }

    get steps() {
        const steps = this.args.orchestrator?.flow?.steps ?? [];
        const currentIndex = steps.indexOf(this.args.orchestrator?.current);

        return steps
            .map((step, index) => ({
                id: step.id,
                title: this.label(step, 'title'),
                description: this.label(step, 'description'),
                state: index < currentIndex ? 'done' : index === currentIndex ? 'current' : 'todo',
            }))
            .filter((step) => step.title);
    }

    /** "Save & exit": what was typed stays in the onboarding context for next time. */
    @action exit() {
        return this.router.transitionTo('auth.login');
    }
}
