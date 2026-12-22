/**
 * Measures the page on screen, so the next start can draw it before anything has loaded
 * (lib/boot-screen). It keeps positions, sizes and colours: text becomes a grey bar, except
 * the interface's own words. No record, name, number or value is kept.
 */

/** The bars around the page. They are drawn for every page of a module; the rest is the page's own. */
export const CHROME = [
    '.fb-context-bar',
    '.fb-canvas-center-slot > *',
    '.fb-top-bar',
    '.fb-dock',
    '.fb-taskbar',
    '.fb-phone-tabbar',
    '.fb-auth-brand',
    '.fb-auth-tools',
    '.fb-auth-steps',
    '.fb-auth-footer',
    '.fb-dock-flyout',
    '.fb-settings-rail',
];

/** The module's menu beside the page, expanded or a strip of icons. Every module's opens in the same place. */
const MENUS = '.fb-dock-flyout, .fb-settings-rail';

/** Sheets over the page (a record's details, a new record's form): drawn on their own page, above it. */
const SHEETS = '.fb-sheet:not(.is-hidden)';

/** Those that are the same in every module. */
const SHARED = '.fb-top-bar, .fb-dock, .fb-taskbar, .fb-phone-tabbar';

/** Words of the interface itself, the same for everybody. */
const OWN_WORDS =
    '.fb-view-switch-views, .fb-phone-tab-label, .fb-top-bar-search-label, .fb-top-bar-kbd, .fb-context-bar-split, .fb-taskbar-status, .fb-auth-brand, .fb-auth-tools, .fb-auth-card label, .fb-auth-card button, .fb-auth-card h1, .fb-auth-card a, .fb-auth-footer, .fb-dock-flyout-title, .fb-dock-flyout-group-title, .fb-dock-flyout-page-title, .fb-dock-flyout-footer, .fb-settings-rail-title, .fb-settings-rail-group, .fb-settings-rail-page-title';

/** Signed out, the card and what belongs to it stay in the middle of the window. */
const CENTERED = '.fb-auth-brand, .fb-auth-card, .fb-auth-steps';

/** Page titles: kept only when the route says the same (`isGeneralTitle`). */
const TITLES = '.fb-taskbar-tab-title, .fb-window-title, .fb-window-sub, .fb-crumbs';

/** Over the page, or of the moment: menus, dialogs, notices, the map. */
const SKIPPED =
    'script, style, template, .fb-sr-only, .sr-only, .fb-canvas-backdrop, .overloader, .flb--default-modal, .fb-window-snap-menu, [role="dialog"], [role="alert"], [role="tooltip"], .fb-taskbar-tab-close, .fb-taskbar-tab-home, .fb-taskbar-tab-badge, [class*="badge"]:empty, .fb-top-bar [class*="badge"], .fb-dock [class*="badge"], .fb-phone-tab-badge, .fb-window-preview';

const VIEW_WORDS = ['table', 'map', 'board', 'list', 'calendar', 'grid', 'kanban', 'home', 'dashboard', 'overview', 'settings', 'all', 'and'];

/** A record's public id (`order_eqskozqiep`), uuid or number. The start screen has the same. */
const RECORD_ID = /^([a-z]+_[a-z0-9]{8,}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d+)$/i;

const MAX_PIECES = 700;
const MAX_ICON = 4000;
const NEUTRAL = 36;
/** Slate surfaces, light or dark, stay under it; the pale tints of a status do not. */
const MAX_SATURATION = 0.6;
/** A control this small is drawn as its outline alone. */
const SMALL = 34;

const BOX = 0;
const BAR = 1;
const LABEL = 2;
const ICON = 3;
const BLOCK = 4;
const IMAGE = 5;

function wordsOf(text) {
    return (
        String(text ?? '')
            .toLowerCase()
            .match(/\p{L}+/gu) ?? []
    );
}

/**
 * Whether a title names a page ("Orders", "Orders · Table") and not a record on it. Every
 * word must be one of the route's own: a customer, driver or order number never is.
 *
 * @param {String} title
 * @param {String} route Route name, e.g. `console.fleet-ops.operations.orders.index`
 * @param {String} [module] The module's own name
 */
export function isGeneralTitle(title, route, module = '') {
    const words = wordsOf(title);
    if (words.length === 0 || /\d/.test(title)) {
        return false;
    }

    const known = new Set([...wordsOf(route), ...wordsOf(module), ...VIEW_WORDS]);
    return words.every((word) => known.has(word) || known.has(`${word}s`) || known.has(word.replace(/s$/, '')));
}

function parseColor(value) {
    // A colour with transparency mixed in CSS comes as `color(srgb r g b / a)`, from 0 to 1.
    const srgb = value.match(/^color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.]+))?\)$/);
    if (srgb) {
        const [r, g, b] = srgb.slice(1, 4).map((part) => Number(part) * 255);
        return { r, g, b, a: Number(srgb[4] ?? 1) };
    }

    // Others (`oklch(…)`) are left as they are.
    if (!value.startsWith('rgb')) {
        return null;
    }

    const parts = value.match(/[\d.]+/g).map(Number);
    return { r: parts[0], g: parts[1], b: parts[2], a: parts[3] ?? 1 };
}

function isSeen(value) {
    const color = parseColor(value);
    return color === null || color.a > 0.02;
}

/** Grey enough to be a surface and not a status: a pale green pill is near grey, but plainly green. */
function isNeutral(value) {
    const color = parseColor(value);
    if (color === null) {
        return false;
    }

    const max = Math.max(color.r, color.g, color.b) / 255;
    const min = Math.min(color.r, color.g, color.b) / 255;
    const saturation = max === min ? 0 : (max - min) / (1 - Math.abs(max + min - 1));
    return (max - min) * 255 <= NEUTRAL && saturation < MAX_SATURATION;
}

function indexIn(list, entry) {
    const key = JSON.stringify(entry);
    const at = list.findIndex((item) => JSON.stringify(item) === key);
    return at > -1 ? at : list.push(entry) - 1;
}

const round = (value) => Math.round(value * 2) / 2;

function intersect(a, b) {
    const left = Math.max(a.left, b.left);
    const top = Math.max(a.top, b.top);
    const right = Math.min(a.right, b.right);
    const bottom = Math.min(a.bottom, b.bottom);

    return right - left > 0.5 && bottom - top > 0.5 ? { left, top, right, bottom } : null;
}

/** Which edges a part keeps to when the window has another size next time. */
export function anchorOf(start, size, total) {
    const after = total - start - size;
    if (size > total * 0.55) {
        return 'both';
    }
    if (Math.abs(start - after) < 4) {
        return 'center';
    }
    return start < after ? 'start' : 'end';
}

function groupFor(element, rect, isChrome) {
    const x = anchorOf(rect.left, rect.right - rect.left, window.innerWidth);
    const y = anchorOf(rect.top, rect.bottom - rect.top, window.innerHeight);

    return {
        x: round(rect.left),
        y: round(rect.top),
        w: round(rect.right - rect.left),
        h: round(rect.bottom - rect.top),
        ax: { start: 'l', end: 'r', center: 'c', both: 's' }[x],
        ay: element.matches(CENTERED) ? 'c' : { start: 't', end: 'b', center: 't', both: 's' }[y],
        chrome: isChrome,
        items: [],
    };
}

class Reader {
    looks = [];
    fonts = [];
    icons = [];
    count = 0;

    constructor(isPublicTitle) {
        this.isPublicTitle = isPublicTitle;
    }

    add(group, kind, rect, ...rest) {
        this.count++;
        group.items.push([kind, round(rect.left - group.x), round(rect.top - group.y), round(rect.right - rect.left), round(rect.bottom - rect.top), ...rest]);
    }

    fontOf(style) {
        return indexIn(this.fonts, [style.fontSize, style.fontWeight, style.letterSpacing, style.color]);
    }

    read(element, group, clip, options) {
        // A sheet is a dialog, but one that belongs to its page: read as its own part.
        const isSkipped = element !== options.own && (element.matches(SKIPPED) || options.without.has(element));
        if (this.count >= MAX_PIECES || isSkipped) {
            return;
        }

        const style = getComputedStyle(element);
        if (style.display === 'none' || style.visibility !== 'visible' || Number(style.opacity) < 0.1) {
            return;
        }

        const rect = element.getBoundingClientRect();
        const shown = intersect(rect, clip);
        const tag = element.tagName.toLowerCase();

        if (tag === 'svg') {
            if (shown) {
                this.readIcon(element, group, rect, style, options);
            }
            return;
        }

        if (['img', 'canvas', 'video', 'iframe'].includes(tag) || element.matches('.leaflet-container, .gm-style')) {
            if (shown) {
                this.readImage(element, group, rect, shown, style, options);
            }
            return;
        }

        const isBox = shown && this.readBox(group, rect, style, options);
        if (isBox && !options.isChrome && rect.width <= SMALL && rect.height <= SMALL) {
            return;
        }

        // The words on a part drawn grey were chosen for its own colour: bars.
        if (!options.isChrome && isSeen(style.backgroundColor) && !isNeutral(style.backgroundColor)) {
            options = { ...options, isGrey: true };
        }

        if (style.display !== 'contents' && style.overflow !== 'visible') {
            if (!shown) {
                return;
            }
            clip = shown;
        }

        if (['input', 'textarea', 'select'].includes(tag)) {
            return;
        }

        for (const child of element.childNodes) {
            if (child.nodeType === Node.ELEMENT_NODE) {
                this.read(child, group, clip, options);
            } else if (child.nodeType === Node.TEXT_NODE && child.data.trim()) {
                this.readText(child, element, group, clip, style, options);
            }
        }
    }

    readBox(group, rect, style, { isChrome }) {
        const widths = [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth];
        const colors = [style.borderTopColor, style.borderRightColor, style.borderBottomColor, style.borderLeftColor];
        const lines = widths.map((width, index) => (isSeen(colors[index]) ? width : '0px'));
        const hasLine = lines.some((width) => parseFloat(width) > 0);
        const hasFill = isSeen(style.backgroundColor);
        const hasShadow = style.boxShadow !== 'none';

        if (!hasFill && !hasLine && !hasShadow) {
            return false;
        }

        // A coloured part of a page is a status or an action of that moment: grey.
        const keeps = (color) => isChrome || isNeutral(color);
        const line = colors[lines.findIndex((width) => parseFloat(width) > 0)] ?? 'rgba(0, 0, 0, 0)';
        const fill = hasFill ? (keeps(style.backgroundColor) ? style.backgroundColor : 'var(--boot-block)') : 'transparent';
        const look = [fill, lines.join(' '), keeps(line) ? line : 'var(--boot-border)', style.borderRadius, hasShadow && keeps(line) ? style.boxShadow : 'none'];

        this.add(group, BOX, rect, indexIn(this.looks, look));
        return true;
    }

    readIcon(element, group, rect, style, { isChrome }) {
        const paths = [...element.querySelectorAll('path')].map((path) => path.getAttribute('d')).filter(Boolean);
        const viewBox = element.getAttribute('viewBox');
        const isIcon = isChrome && rect.width <= 48 && rect.height <= 48 && viewBox && paths.length > 0 && paths.length <= 4 && paths.join('').length <= MAX_ICON;

        if (isIcon) {
            this.add(group, ICON, rect, this.fontOf(style), indexIn(this.icons, [viewBox, ...paths]));
        } else if (isChrome && rect.width <= 48) {
            this.add(group, BLOCK, rect, '4px');
        }
    }

    readImage(element, group, rect, shown, style, { isChrome }) {
        const source = element.tagName === 'IMG' ? element.currentSrc : '';
        // Only the console's own mark: other pictures (a driver, a vehicle) are somebody's.
        if (isChrome && element.closest('.fb-context-bar-logo, .fb-auth-brand') && /^https?:/.test(source) && source.length <= 300) {
            this.add(group, IMAGE, rect, source, style.borderRadius);
            return;
        }
        this.add(group, BLOCK, shown, style.borderRadius);
    }

    readText(node, element, group, clip, style, { isGrey }) {
        const range = document.createRange();
        range.selectNodeContents(node);
        const text = node.data.trim();
        // A number is a count or a record's, wherever it stands.
        const isLabel = !isGrey && !/\d/.test(text) && (element.closest(OWN_WORDS) !== null || (element.closest(TITLES) !== null && this.isPublicTitle(text)));
        const lines = [...range.getClientRects()];

        if (isLabel && lines.length === 1) {
            const shown = intersect(lines[0], clip);
            if (shown) {
                this.add(group, LABEL, shown, this.fontOf(style), text.slice(0, 48));
            }
            return;
        }

        for (const line of lines.slice(0, 6)) {
            const shown = intersect(line, clip);
            if (shown && shown.right - shown.left > 3) {
                const height = Math.min((shown.bottom - shown.top) * 0.62, 18);
                const top = shown.top + (shown.bottom - shown.top - height) / 2;
                this.add(group, BAR, { left: shown.left, right: shown.right, top, bottom: top + height });
            }
        }
    }
}

/**
 * The address a page is kept under, without the record it shows: one order's details stand
 * for every order's, and no record's id is kept.
 *
 * @param {String} path e.g. `/fleet-ops/order_eqskozqiep`
 * @return {String} e.g. `/fleet-ops/:id`
 */
export function deskPath(path) {
    return path
        .replace(/(.)\/+$/, '$1')
        .split('/')
        .map((part) => (RECORD_ID.test(part) ? ':id' : part))
        .join('/');
}

/** The page on screen: the canvas shell, the sign-in card or the classic layout. */
export function deskElement(doc = document) {
    return doc.querySelector('.ember-application .fb-canvas, .fb-auth-shell, .fleetbase-next-container');
}

/** Whether something on the page is still on its way, or covers it. */
export function isDeskBusy(root) {
    // A window, sheet or menu opening: one that keeps going (a pulsing marker) does not count.
    const isMoving = root.getAnimations({ subtree: true }).some((animation) => animation.playState === 'running' && animation.effect.getComputedTiming().endTime !== Infinity);
    const isWithoutLogo = root.querySelector('.fb-auth-brand:not(:has(img))') !== null;

    return (
        isMoving ||
        isWithoutLogo ||
        document.querySelector('#boot-loader, .overloader, .fb-window-skeleton, .flb--default-modal.show') !== null ||
        root.querySelector('[aria-busy="true"]') !== null
    );
}

/** Whether a part of the page is scrolled. */
function isScrolled(root) {
    return [...root.querySelectorAll('.fb-canvas-content, .fb-window-body, .fb-window-body *, .fb-sheet *')].some((element) => element.scrollTop > 0);
}

function groundOf(root) {
    const grid = root.matches('.fb-auth-shell') ? root : root.querySelector('.fb-canvas-dot-grid');
    const own = getComputedStyle(root);
    if (!grid) {
        const backdrop = root.querySelector('.leaflet-container, .gm-style');
        const fill = backdrop && getComputedStyle(backdrop).backgroundColor;
        return [fill && isSeen(fill) ? fill : own.backgroundColor];
    }

    const style = getComputedStyle(grid);
    return [isSeen(style.backgroundColor) ? style.backgroundColor : own.backgroundColor, style.backgroundImage, style.backgroundSize];
}

/**
 * Measures the page.
 *
 * @param {Object} [options]
 * @param {Element} [options.root]
 * @param {Function} [options.isPublicTitle] Whether a title may be kept as text
 * @return {Object|null} `{ w, h, narrow, ground, groups, looks, fonts, icons }`, or null
 *   without a page, or with one that is scrolled: the next start shows it from its top
 */
export function measureDesk({ root = deskElement(), isPublicTitle = () => false } = {}) {
    if (!root || isScrolled(root)) {
        return null;
    }

    const screen = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
    const reader = new Reader(isPublicTitle);
    const bars = [...root.querySelectorAll(CHROME.join(', '))].filter((element) => element.getClientRects().length > 0);
    const groups = [];

    // The bars first: a long page must not leave none of the pieces for them.
    const chrome = bars.map((element) => {
        const group = groupFor(element, element.getBoundingClientRect(), true);
        group.shared = element.matches(SHARED);
        group.menu = element.matches(MENUS);
        reader.read(element, group, screen, { isChrome: true, without: new Set() });
        return group;
    });

    const isShown = (element) => element.getClientRects().length > 0;
    const sheets = [...root.querySelectorAll(SHEETS)].filter(isShown);
    const without = new Set([...bars, ...sheets]);
    const windows = [...root.querySelectorAll('.fb-window.is-framed, .fb-split-pane, .fb-auth-card')].filter(isShown);
    for (const content of [...(windows.length > 0 ? windows : [root]), ...sheets]) {
        const rect = intersect(content.getBoundingClientRect(), screen);
        if (rect) {
            const group = groupFor(content, rect, false);
            const { borderRadius, boxShadow } = getComputedStyle(content);
            group.look = [borderRadius, boxShadow];
            reader.read(content, group, rect, { isChrome: false, without, own: content });
            groups.push(group);
        }
    }

    return {
        w: window.innerWidth,
        h: window.innerHeight,
        narrow: window.innerWidth <= 640,
        ground: groundOf(root),
        groups: [...groups, ...chrome],
        looks: reader.looks,
        fonts: reader.fonts,
        icons: reader.icons,
    };
}
