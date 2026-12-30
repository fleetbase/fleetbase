/**
 * A small Markdown reader for text an administrator writes and anybody can see: paragraphs, line
 * breaks, lists, **bold**, *italic* and links. It returns plain nodes and never HTML, which
 * `<Markdown />` draws as elements, so nothing in the text can become markup or a script.
 */

const SCRIPTS = /<(script|style)\b[^]*?(?:<\/\1\s*>|$)/gi;
const COMMENTS = /<!--[^]*?(?:-->|$)/g;
/** An HTML tag, but not an `<https://…>` link, a bare `<` or an escaped one, which is kept as $1. */
const TAGS = /(\\<)|<\/?[a-z][a-z0-9-]*(?:[\s/][^>]*)?>/gi;

const BULLET = /^\s{0,3}[-*+]\s+(.*)$/;
const NUMBER = /^\s{0,3}\d{1,9}[.)]\s+(.*)$/;

const INLINE = new RegExp(
    [
        /\\(?<escaped>[\\`*_{}[\]()#+\-.!<>])/,
        /\[(?<label>[^\]]+)\]\((?<target>[^\s()]*(?:\([^\s()]*\)[^\s()]*)*)(?:\s+"[^"]*")?\)/,
        /<(?<wrapped>https?:\/\/[^\s<>]+)>/,
        /(?<bare>https?:\/\/[^\s<>]*[^\s<>.,;:!?'"()[\]*_])/,
        /\*\*(?<strong>\S|\S[^]*?\S)\*\*(?!\*)/,
        /\b__(?<strongToo>\S|\S[^]*?\S)__\b/,
        /\*(?<em>[^\s*]|[^\s*][^]*?\S)\*/,
        /\b_(?<emToo>[^\s_]|[^\s_][^]*?\S)_\b/,
    ]
        .map((part) => part.source)
        .join('|'),
    'gi'
);

/** The address when it is a web link, or null: `javascript:`, `data:` and the rest never become one. */
export function webLink(target) {
    try {
        const url = new URL(target);
        return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
    } catch {
        return null;
    }
}

function textNodes(text) {
    return text
        .split('\n')
        .flatMap((line, index) => [index > 0 && { type: 'break' }, line !== '' && { type: 'text', text: line }])
        .filter(Boolean);
}

function link(target, children) {
    const href = webLink(target);
    return href ? [{ type: 'link', href, children }] : children;
}

function parseInline(text, isInLink = false) {
    const nodes = [];
    let end = 0;

    for (const match of text.matchAll(INLINE)) {
        const { escaped, label, target, wrapped, bare, strong, strongToo, em, emToo } = match.groups;
        const address = wrapped ?? bare;
        nodes.push(...textNodes(text.slice(end, match.index)));
        end = match.index + match[0].length;

        if (escaped) {
            nodes.push(...textNodes(escaped));
        } else if (label) {
            nodes.push(...link(target, parseInline(label, true)));
        } else if (address) {
            // A link cannot hold another one.
            nodes.push(...(isInLink ? textNodes(address) : link(address, textNodes(address))));
        } else if (strong ?? strongToo) {
            nodes.push({ type: 'strong', children: parseInline(strong ?? strongToo, isInLink) });
        } else {
            nodes.push({ type: 'em', children: parseInline(em ?? emToo, isInLink) });
        }
    }

    return [...nodes, ...textNodes(text.slice(end))];
}

/**
 * @param {String} markdown
 * @return {Array<{type: String, text?: String, href?: String, children?: Array}>} Nothing for an empty text
 */
export default function parseMarkdown(markdown) {
    const lines = String(markdown ?? '')
        .replace(/\r\n?/g, '\n')
        .replace(SCRIPTS, '')
        .replace(COMMENTS, '')
        .replace(TAGS, '$1')
        .split('\n');
    const blocks = [];
    let open = null;

    for (const line of lines) {
        const bullet = line.match(BULLET);
        const item = bullet ?? line.match(NUMBER);
        const type = item ? (bullet ? 'bullets' : 'numbers') : 'paragraph';

        if (line.trim() === '') {
            open = null;
            continue;
        }

        if (open?.type !== type) {
            open = { type, lines: [] };
            blocks.push(open);
        }
        open.lines.push((item ? item[1] : line).trim());
    }

    return blocks.map(({ type, lines }) => ({
        type,
        children: type === 'paragraph' ? parseInline(lines.join('\n')) : lines.map((line) => ({ type: 'item', children: parseInline(line) })),
    }));
}
