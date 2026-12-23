import { tracked } from '@glimmer/tracking';
import { debug } from '@ember/debug';
import { library } from '@fortawesome/fontawesome-svg-core';
import { loadScript } from '@fleetbase/ember-core/utils/runtime-engines';

/** How long to wait, in ms, before asking again for a pack that could not be downloaded. */
const RETRIES = [2000, 10000, 60000];

/**
 * The Font Awesome icons a production build does not start with (lib/icon-packs). They come once
 * the first page is there, or as soon as one of them is on it. Until then such an icon takes its
 * room and draws nothing. In any other build every icon is there from the start.
 */
export class IconPacks {
    /** Changes when a pack arrives; an icon that was blank reads it, and so is drawn again. */
    @tracked arrived = 0;

    loading = {};
    failures = 0;

    constructor({ load = loadScript, find = (pack) => window.require(`@fortawesome/${pack}`), doc = document } = {}) {
        Object.assign(this, { load, find });
        const content = doc.querySelector('meta[name="fleetbase:icons"]')?.content;
        this.addresses = content ? JSON.parse(content) : {};
    }

    get isComplete() {
        return this.arrived >= Object.keys(this.addresses).length;
    }

    /**
     * @param {String} pack `free-solid-svg-icons`
     * @return {Promise<Object>} the pack's module
     */
    loadPack(pack) {
        this.loading[pack] ??= this.load(this.addresses[pack])
            .then(() => {
                const icons = this.find(pack);
                // loader.js gives the module a `default`, which is no icon.
                library.add(...Object.values(icons).filter(({ iconName }) => iconName));
                this.arrived += 1;
                return icons;
            })
            .catch((error) => {
                delete this.loading[pack];
                throw error;
            });

        return this.loading[pack];
    }

    /** Downloads every pack that is not here. Never rejects: a pack that fails is asked for again a few times, and when the connection is back. */
    async loadAll() {
        const results = await Promise.allSettled(Object.keys(this.addresses).map((pack) => this.loadPack(pack)));
        const failed = results.find(({ status }) => status === 'rejected');
        if (!failed) {
            return;
        }

        debug(`[icon-packs] ${failed.reason?.message}`);
        const again = () => {
            clearTimeout(this.timer);
            window.removeEventListener('online', again);
            this.loadAll();
        };
        clearTimeout(this.timer);
        if (this.failures < RETRIES.length) {
            this.timer = setTimeout(again, RETRIES[this.failures]);
        }
        this.failures += 1;
        window.addEventListener('online', again, { once: true });
    }

    /** Starts the download, unless it has been started. */
    request() {
        this.requested ??= Promise.resolve().then(() => this.loadAll());
    }
}

export default new IconPacks();

/**
 * Makes `<FaIcon>` draw a blank icon again when its pack arrives.
 *
 * @param {Class} FaIcon the component, which the console and every engine share
 * @param {IconPacks} packs
 */
export function drawWhenArrived(FaIcon, packs) {
    const { get } = Object.getOwnPropertyDescriptor(FaIcon.prototype, 'abstractIcon');

    Object.defineProperty(FaIcon.prototype, 'abstractIcon', {
        configurable: true,
        get() {
            const icon = get.call(this);
            // In this order, so only the blank ones are drawn again.
            if (icon && isBlank(icon) && !packs.isComplete) {
                packs.request();
            }

            return icon;
        },
    });
}

/** Whether nothing is drawn: a path without a line, inside the groups a mask or transform adds. */
function isBlank({ tag, attributes, children = [] }) {
    return tag === 'path' ? !attributes?.d : children.length > 0 && children.every(isBlank);
}
