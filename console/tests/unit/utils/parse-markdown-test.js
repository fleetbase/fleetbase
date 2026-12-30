import { module, test } from 'qunit';
import parseMarkdown, { webLink } from '@fleetbase/console/utils/parse-markdown';

const text = (value) => ({ type: 'text', text: value });

/** The nodes of a text that is one paragraph. */
function inline(markdown) {
    const [paragraph, ...rest] = parseMarkdown(markdown);
    return rest.length === 0 && paragraph.type === 'paragraph' ? paragraph.children : null;
}

/** Every address in a tree of nodes. */
function addresses(nodes) {
    return nodes.flatMap((node) => [...(node.href ? [node.href] : []), ...addresses(node.children ?? [])]);
}

module('Unit | Utility | parse-markdown', function () {
    test('nothing comes of an empty text', function (assert) {
        for (const empty of [undefined, null, '', ' \n\t\n ', '<b></b>', '<!-- note -->']) {
            assert.deepEqual(parseMarkdown(empty), [], JSON.stringify(empty));
        }
    });

    test('it reads paragraphs, line breaks and lists', function (assert) {
        assert.deepEqual(parseMarkdown('One\r\ntwo\n\nThree\n- a\n* b\n1. c\n2) d'), [
            { type: 'paragraph', children: [text('One'), { type: 'break' }, text('two')] },
            { type: 'paragraph', children: [text('Three')] },
            {
                type: 'bullets',
                children: [
                    { type: 'item', children: [text('a')] },
                    { type: 'item', children: [text('b')] },
                ],
            },
            {
                type: 'numbers',
                children: [
                    { type: 'item', children: [text('c')] },
                    { type: 'item', children: [text('d')] },
                ],
            },
        ]);
    });

    test('it reads bold and italic, one inside the other too', function (assert) {
        assert.deepEqual(inline('**a** __b__ *c* _d_'), [
            { type: 'strong', children: [text('a')] },
            text(' '),
            { type: 'strong', children: [text('b')] },
            text(' '),
            { type: 'em', children: [text('c')] },
            text(' '),
            { type: 'em', children: [text('d')] },
        ]);
        assert.deepEqual(inline('***x***'), [{ type: 'strong', children: [{ type: 'em', children: [text('x')] }] }]);
    });

    test('it leaves alone what is not Markdown', function (assert) {
        for (const plain of ['2 * 3 * 4', 'snake_case_name', '1 < 5 > 3', 'a [b] (c)']) {
            assert.deepEqual(inline(plain), [text(plain)], plain);
        }
        assert.deepEqual(inline('\\*a'), [text('*'), text('a')], 'an escaped character is itself');
        assert.deepEqual(inline('\\<b\\>'), [text('<'), text('b'), text('>')], 'an escaped tag is only its characters');
    });

    test('it reads links, written in full or as an address', function (assert) {
        assert.deepEqual(inline('[our **terms**](https://example.com/a_(b) "Terms")'), [
            { type: 'link', href: 'https://example.com/a_(b)', children: [text('our '), { type: 'strong', children: [text('terms')] }] },
        ]);
        assert.deepEqual(inline('See http://example.com/a_b_c.'), [
            text('See '),
            { type: 'link', href: 'http://example.com/a_b_c', children: [text('http://example.com/a_b_c')] },
            text('.'),
        ]);
        assert.deepEqual(addresses(parseMarkdown('<https://example.com/x>')), ['https://example.com/x']);
        assert.deepEqual(
            inline('[https://example.com/a](https://example.com/b)'),
            [{ type: 'link', href: 'https://example.com/b', children: [text('https://example.com/a')] }],
            'no link inside a link'
        );
    });

    test('only http and https addresses become links', function (assert) {
        for (const target of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,x', 'vbscript:x', 'mailto:a@example.com', '/terms', '//example.com', 'https://', '']) {
            assert.strictEqual(webLink(target), null, target);
            assert.deepEqual(inline(`[label](${target})`), [text('label')], `the words stay: ${target}`);
        }
        assert.strictEqual(webLink('java\nscript:alert(1)'), null);
        assert.strictEqual(webLink('HTTPS://Example.com/a'), 'https://example.com/a');
    });

    test('it strips HTML, and scripts with what is in them', function (assert) {
        assert.deepEqual(inline('<script>alert(1)</script>Hi <b onclick="alert(1)">you</b><img src=x onerror=alert(1)>'), [text('Hi you')]);
        assert.deepEqual(parseMarkdown('<script>alert(1)'), [], 'one that is never closed');
        assert.deepEqual(parseMarkdown('<style>\nbody { display: none }\n</style>'), []);
        assert.deepEqual(inline('<a href="javascript:alert(1)">here</a>'), [text('here')]);
    });
});
