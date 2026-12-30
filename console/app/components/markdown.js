import Component from '@glimmer/component';
import parseMarkdown from '../utils/parse-markdown';

/**
 * Text written in Markdown, drawn as elements and never as HTML. Nothing at all without a text.
 *
 * @param {String} text
 */
export default class MarkdownComponent extends Component {
    get nodes() {
        return parseMarkdown(this.args.text);
    }
}
