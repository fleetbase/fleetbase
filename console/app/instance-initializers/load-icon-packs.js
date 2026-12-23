import FaIcon from '@fortawesome/ember-fontawesome/components/fa-icon';
import iconPacks, { drawWhenArrived } from '../utils/icon-packs';

/** Has the rest of the icons downloaded once the first page is there (utils/icon-packs). */
export function initialize(appInstance) {
    if (iconPacks.isComplete) {
        return;
    }

    drawWhenArrived(FaIcon, iconPacks);

    const whenIdle = window.requestIdleCallback ?? ((callback) => setTimeout(callback, 200));
    appInstance.lookup('service:router').one('routeDidChange', () => whenIdle(() => iconPacks.request()));
}

export default { initialize };
