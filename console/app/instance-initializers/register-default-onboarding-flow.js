export function initialize(owner) {
    const registry = owner.lookup('service:onboarding-registry');
    if (registry) {
        const defaultFlow = {
            id: 'default@v1',
            entry: 'signup',
            // B6: every step renders in the set-up shell, with the steps rail beside it.
            wrapper: 'onboarding/shell',
            steps: [
                {
                    id: 'signup',
                    component: 'onboarding/form',
                    next: 'verify-email',
                    titleKey: 'onboard.steps.signup.title',
                    descriptionKey: 'onboard.steps.signup.description',
                },
                {
                    id: 'verify-email',
                    component: 'onboarding/verify-email',
                    titleKey: 'onboard.steps.verify-email.title',
                    descriptionKey: 'onboard.steps.verify-email.description',
                },
            ],
        };

        registry.registerFlow(defaultFlow);
    }
}

export default {
    initialize,
};
