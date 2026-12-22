/**
 * Draws the start screen and says what the console is waiting for. Runs right after
 * `#boot-loader`, before any other file has arrived. No dependency, and nothing here may
 * stop the console: an error leaves the plain start message in place.
 *
 * Reads    `fleetbase:boot-desk` in localStorage, written by app/services/boot-desk.js.
 * Listens  `fleetbase:boot` on window: { step, state, name, done, total, retryIn, offline }.
 * Sends    `fleetbase:boot-skip` (do not wait for this module), `fleetbase:boot-retry`.
 */
(function (w, d) {
    var boot = w.fleetbaseBoot || (w.fleetbaseBoot = {});
    var root = d.getElementById('boot-loader');
    var NEW_STYLES_WAIT = 20000;

    // The style files first: whatever happens below, the console needs them.
    boot.stylesReady = Promise.resolve();
    if (boot.held) {
        var comment = null;
        for (var node = d.head.firstChild; node; node = node.nextSibling) {
            if (node.nodeType === 8 && node.data.indexOf('stylesheet') > -1) {
                comment = node;
            }
        }
        if (comment) {
            var holder = d.createElement('template');
            holder.innerHTML = comment.data;
            var waits = [];
            [].slice.call(holder.content.querySelectorAll('link')).forEach(function (tag) {
                var link = d.createElement('link');
                [].slice.call(tag.attributes).forEach(function (attribute) {
                    link.setAttribute(attribute.name, attribute.value);
                });
                waits.push(
                    new Promise(function (resolve) {
                        link.onload = function () {
                            resolve();
                        };
                        link.onerror = function () {
                            resolve();
                            fail('files');
                        };
                        setTimeout(resolve, NEW_STYLES_WAIT);
                    })
                );
                d.head.insertBefore(link, comment);
            });
            d.head.removeChild(comment);
            boot.stylesReady = Promise.all(waits);
        }
    }

    // The scripts next. From the browser's cache they would run before it has painted once, so
    // they wait for one frame. Their tags become a comment, as the style files' did, and come
    // back in the same order as soon as that frame is out; meanwhile they already download.
    function holdScripts() {
        var copy = function (tag, into) {
            [].slice.call(tag.attributes).forEach(function (attribute) {
                into.setAttribute(attribute.name, attribute.value);
            });
            return into;
        };
        var isBack = false;
        var bringBack = function () {
            if (isBack) {
                return;
            }
            isBack = true;
            var held = null;
            for (var node = d.body.firstChild; node; node = node.nextSibling) {
                if (node.nodeType === 8 && node.data.indexOf('<script') > -1) {
                    held = node;
                }
            }
            if (!held) {
                return;
            }
            var holder = d.createElement('template');
            holder.innerHTML = held.data;
            var tags = [].slice.call(holder.content.querySelectorAll('script'));
            tags.forEach(function (tag) {
                var early = d.createElement('link');
                early.rel = 'preload';
                early.as = 'script';
                ['integrity', 'crossorigin'].forEach(function (name) {
                    if (tag.getAttribute(name)) {
                        early.setAttribute(name, tag.getAttribute(name));
                    }
                });
                early.href = tag.getAttribute('src');
                d.head.appendChild(early);
            });
            var isRun = false;
            var run = function () {
                if (isRun) {
                    return;
                }
                isRun = true;
                tags.forEach(function (tag) {
                    var script = copy(tag, d.createElement('script'));
                    script.async = false;
                    script.isFleetbaseStart = true;
                    d.body.insertBefore(script, held);
                });
                d.body.removeChild(held);
            };
            w.requestAnimationFrame(function () {
                setTimeout(run, 0);
            });
            // A tab in the background paints nothing: no frame to wait for.
            setTimeout(run, d.hidden ? 0 : 1000);
        };
        d.addEventListener('DOMContentLoaded', bringBack);
        d.write('<!' + '--');
    }

    var WORDS = {
        opening: 'Opening {page}',
        still: 'Still opening {page}',
        modules: '{done} of {total} modules ready',
        slow: 'This is slower than usual',
        slowFiles: 'The console’s files are still downloading.',
        slowModule: '{name} has not answered for {seconds} seconds.',
        slowServer: 'Fleetbase has not answered for {seconds} seconds.',
        offline: 'Can’t reach Fleetbase',
        offlineRetry: 'Trying again in {seconds} seconds.',
        offlineNow: 'Trying again now.',
        offlineDesk: 'The layout comes from this computer. Nothing here is live.',
        failedFile: 'A part of Fleetbase didn’t download',
        failedFileBody: 'Reload to try again. If it keeps happening, check the connection or ask your administrator.',
        failed: 'Fleetbase couldn’t start',
        failedBody: 'Reload to try again. If it keeps happening, send the steps below to your administrator.',
        skip: 'Start without {name}',
        reload: 'Reload',
        retry: 'Try now',
        show: 'Show steps',
        hide: 'Hide steps',
        ready: '{page} ready',
        files: 'Console files',
        module: 'Modules',
        account: 'Your account',
        workspace: 'Your workspace',
        page: 'Page',
        signin: 'sign-in',
    };
    var STEPS = ['files', 'module', 'account', 'workspace', 'page'];
    var saved = boot.saved;
    var words = (saved && saved.words) || {};
    var now = { step: 'files', state: 'now', since: performance.now() };
    var counts = { files: 0 };
    var open = false;
    var stage = 0;
    var timers = [];
    var note = null;
    var live = null;
    var left = false;
    var lastError = null;
    var started = false;

    function say(key, values) {
        return (words[key] || WORDS[key]).replace(/\{(\w+)\}/g, function (all, name) {
            return values && values[name] !== undefined ? values[name] : '';
        });
    }

    function el(tag, className, text) {
        var element = d.createElement(tag);
        if (className) {
            element.className = className;
        }
        if (text !== undefined) {
            element.textContent = text;
        }
        return element;
    }

    // ── The picture ────────────────────────────────────────────────────────────────
    var narrow = w.innerWidth <= 640;
    var path = w.location.pathname.replace(/\/+$/, '') || '/';
    var isSignIn = !boot.user && /^\/(auth(\/login)?)?$/.test(path);
    // Signing up, an invitation, an app's consent: the same card in the middle of the dots.
    var isOutside = isSignIn || (!boot.user && section(path) === 'auth') || /^(onboard|join|oauth|install)$/.test(section(path));
    var desk = null;
    var pageName = null;

    function section(url) {
        return url.split('/')[1] || '';
    }

    // As app/utils/boot-desk.js keeps it: one order's details stand for every order's.
    function deskPath(url) {
        return url
            .split('/')
            .map(function (part) {
                return /^([a-z]+_[a-z0-9]{8,}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d+)$/i.test(part) ? ':id' : part;
            })
            .join('/');
    }

    function findDesk() {
        if (!saved || !saved.desks || (isOutside && !isSignIn)) {
            return null;
        }
        var list = saved.desks.filter(function (item) {
            // A sign-in page without the dots is of an earlier version.
            return item.narrow === narrow && (item.user || null) === boot.user && item.theme === boot.theme && (item.user || (item.ground && item.ground[1]));
        });
        var same = list.filter(function (item) {
            // Every address leads a signed-out visitor to the one sign-in page.
            return isSignIn || deskPath(item.path) === deskPath(path);
        })[0];
        if (same) {
            return { item: same, page: true };
        }
        // Another page of a module opened before: its bars are known, its contents are not.
        var near = list.filter(function (item) {
            return boot.user && section(item.path) === section(path);
        })[0];
        // Elsewhere only the bars every module has.
        var any = near || (boot.user && list[0]);
        return any ? { item: any, page: false, shared: !near } : null;
    }

    function place(element, x, y, width, height) {
        element.style.left = x + 'px';
        element.style.top = y + 'px';
        element.style.width = width + 'px';
        element.style.height = height + 'px';
    }

    // Only its outline: another module's menu, which opens in the same place, has other pages.
    function drawGroup(group, item, bare) {
        var box = el('div', 'boot-group' + (group.chrome ? ' is-chrome' : ''));
        var dw = w.innerWidth - item.w;
        var dh = w.innerHeight - item.h;
        var x = group.x;
        var y = group.y;
        var width = group.w;
        var height = group.h;
        // The window may have another size than last time: each bar keeps to its own edge.
        if (group.ax === 'r') {
            x += dw;
        } else if (group.ax === 'c') {
            x += dw / 2;
        } else if (group.ax === 's') {
            width += dw;
        }
        if (group.ay === 'b') {
            y += dh;
        } else if (group.ay === 'c') {
            y += dh / 2;
        } else if (group.ay === 's') {
            height += dh;
        }
        place(box, x, y, Math.max(width, 0), Math.max(height, 0));
        if (group.look) {
            box.style.borderRadius = group.look[0];
            box.style.boxShadow = group.look[1];
        }

        (bare ? group.items.slice(0, 1) : group.items).forEach(function (piece) {
            var kind = piece[0];
            var px = piece[1];
            var py = piece[2];
            var pw = piece[3];
            var ph = piece[4];
            var part;
            if (group.ax === 's' && dw) {
                if (pw > group.w * 0.6) {
                    pw += dw;
                } else if (px > group.w * 0.6) {
                    px += dw;
                }
            }
            if (group.ay === 's' && dh && ph > group.h * 0.6) {
                ph += dh;
            }
            if (kind === 0) {
                var look = item.looks[piece[5]];
                part = el('div');
                part.style.backgroundColor = look[0];
                part.style.borderStyle = 'solid';
                part.style.borderWidth = look[1];
                part.style.borderColor = look[2];
                part.style.borderRadius = look[3];
                part.style.boxShadow = look[4];
            } else if (kind === 1) {
                part = el('div', 'boot-bar');
            } else if (kind === 2) {
                var font = item.fonts[piece[5]];
                part = el('div', 'boot-label', piece[6]);
                part.style.fontSize = font[0];
                part.style.fontWeight = font[1];
                part.style.letterSpacing = font[2];
                part.style.color = font[3];
                part.style.lineHeight = ph + 'px';
            } else if (kind === 3) {
                var icon = item.icons[piece[6]];
                var svg = 'http://www.w3.org/2000/svg';
                part = d.createElementNS(svg, 'svg');
                part.setAttribute('viewBox', icon[0]);
                part.style.color = item.fonts[piece[5]][3];
                icon.slice(1).forEach(function (shape) {
                    var line = d.createElementNS(svg, 'path');
                    line.setAttribute('d', shape);
                    line.setAttribute('fill', 'currentColor');
                    part.appendChild(line);
                });
            } else if (kind === 4) {
                part = el('div', 'boot-block');
                part.style.borderRadius = piece[5];
            } else {
                part = el('img');
                part.alt = '';
                part.onerror = function () {
                    part.style.visibility = 'hidden';
                };
                part.src = piece[5];
                part.style.borderRadius = piece[6];
                part.style.objectFit = 'cover';
            }
            place(part, px, py, Math.max(pw, 0), Math.max(ph, 0));
            box.appendChild(part);
        });
        return box;
    }

    function draw() {
        var picture = el('div', 'boot-desk');
        picture.setAttribute('aria-hidden', 'true');
        desk = findDesk();
        if (desk) {
            pageName = desk.page ? desk.item.name : null;
            if (desk.item.ground) {
                picture.style.backgroundColor = desk.item.ground[0];
                if (/^radial-gradient\([^;]*\)$/.test(desk.item.ground[1])) {
                    picture.style.backgroundImage = desk.item.ground[1];
                    picture.style.backgroundSize = desk.item.ground[2];
                }
            }
            desk.item.groups.forEach(function (group) {
                if (desk.page || (desk.shared ? group.shared : group.chrome)) {
                    picture.appendChild(drawGroup(group, desk.item));
                } else if (desk.shared && group.menu) {
                    picture.appendChild(drawGroup(group, desk.item, true));
                }
            });
        } else if (isOutside) {
            root.classList.add('is-auth');
            var column = el('div', 'boot-column');
            column.appendChild(el('i', 'boot-logo'));
            var card = column.appendChild(el('div', 'boot-card'));
            // A title, a field and its label, the button; signing in has more ways under them.
            (isSignIn ? 'title label field field line row line row' : 'title label field field line').split(' ').forEach(function (name) {
                card.appendChild(el('i', 'is-' + name));
            });
            picture.appendChild(column);
            picture.appendChild(el('i', 'boot-pill'));
        }
        if (isSignIn) {
            pageName = say('signin');
        }
        pageName = pageName || 'Fleetbase';
        root.appendChild(picture);
    }

    // ── The words ──────────────────────────────────────────────────────────────────
    function seconds(from) {
        return Math.max(1, Math.round((performance.now() - from) / 1000));
    }

    function button(label, className, action) {
        var element = el('button', className, label);
        element.type = 'button';
        element.onclick = action;
        return element;
    }

    function reload() {
        w.location.reload();
    }

    function send(name) {
        w.dispatchEvent(new CustomEvent(name));
    }

    function stepList() {
        var list = el('ul', 'boot-steps');
        var at = STEPS.indexOf(now.step);
        STEPS.forEach(function (step, index) {
            if (!boot.user && (step === 'account' || step === 'workspace')) {
                return;
            }
            var bad = index === at && (now.state === 'failed' || now.state === 'offline');
            var row = el('li', bad ? 'is-bad' : index < at ? 'is-done' : index === at ? 'is-now' : '');
            row.appendChild(d.createTextNode(step === 'page' ? pageName.charAt(0).toUpperCase() + pageName.slice(1) : say(step)));
            if (step === 'files' && counts.files) {
                row.appendChild(el('span', '', String(counts.files)));
            }
            if (step === 'module' && counts.total) {
                row.appendChild(el('span', '', counts.done + ' / ' + counts.total + (index === at && now.name ? ', ' + now.name : '')));
            }
            list.appendChild(row);
        });
        return list;
    }

    function message() {
        var actions = [];
        var title;
        var body = '';
        if (now.state === 'failed') {
            title = say(now.step === 'files' ? 'failedFile' : 'failed');
            body = say(now.step === 'files' ? 'failedFileBody' : 'failedBody');
            actions.push(button(say('reload'), 'is-primary', reload));
        } else if (now.state === 'offline') {
            var rest = Math.ceil((now.until - performance.now()) / 1000);
            title = say('offline');
            body = (rest > 1 ? say('offlineRetry', { seconds: rest }) : say('offlineNow')) + (desk ? ' ' + say('offlineDesk') : '');
            actions.push(
                button(say('retry'), 'is-primary', function () {
                    now.until = 0;
                    render();
                    if (now.reload) {
                        reload();
                    } else {
                        send('fleetbase:boot-retry');
                    }
                })
            );
        } else if (stage === 3) {
            title = say('slow');
            // A step that has only just begun is not the one to blame.
            if (performance.now() - now.since < 5000) {
                body = now.step === 'module' && counts.total ? say('modules', counts) + '.' : '';
            } else if (now.step === 'files') {
                body = say('slowFiles');
            } else if (now.step === 'module' && now.name) {
                body = say('slowModule', { name: now.name, seconds: seconds(now.since) });
                actions.push(
                    button(say('skip', { name: now.name }), 'is-primary', function () {
                        send('fleetbase:boot-skip');
                    })
                );
            } else {
                body = say('slowServer', { seconds: seconds(now.since) });
            }
            actions.push(button(say('reload'), actions.length ? '' : 'is-primary', reload));
        } else {
            title = say(stage === 2 ? 'still' : 'opening', { page: pageName });
            if (stage === 2 && now.step === 'module' && counts.total) {
                title += '. ' + say('modules', counts);
            }
        }
        return { title: title, body: body, actions: actions };
    }

    var spoken = '';

    function render() {
        if (left || !root || (!stage && now.state === 'now')) {
            return;
        }
        var text = message();
        var full = text.actions.length > 0 || open;
        // A button being used keeps the focus when the note is drawn again.
        var focused = note && note.contains(d.activeElement) ? d.activeElement.textContent : null;
        var next = el('div', 'boot-note' + (full ? ' is-open' : '') + (now.state === 'now' ? '' : ' is-stopped'));
        var head = el('div', 'boot-head');
        var dots = el('div', 'boot-dots');
        for (var i = 0; i < 3; i++) {
            dots.appendChild(el('i'));
        }
        head.appendChild(dots);
        head.appendChild(el(full ? 'strong' : 'span', '', text.title));
        next.appendChild(head);
        if (text.body) {
            next.appendChild(el('p', '', text.body));
        }
        if (open) {
            next.appendChild(stepList());
        }
        if (stage >= 2 || now.state !== 'now') {
            var toggle = button(say(open ? 'hide' : 'show'), 'is-quiet', function () {
                open = !open;
                render();
            });
            toggle.setAttribute('aria-expanded', String(open));
            if (full) {
                text.actions.push(toggle);
            } else {
                head.appendChild(toggle);
            }
        }
        if (full) {
            var row = el('div', 'boot-actions');
            text.actions.forEach(function (action) {
                row.appendChild(action);
            });
            next.appendChild(row);
        }
        if (note) {
            next.style.animation = 'none';
            root.replaceChild(next, note);
        } else {
            root.appendChild(next);
        }
        note = next;
        if (focused) {
            [].slice.call(next.querySelectorAll('button')).forEach(function (action) {
                if (action.textContent === focused || action.hasAttribute('aria-expanded')) {
                    action.focus();
                }
            });
        }

        // Said once per change. Counts and countdowns are for the eye only.
        var key = now.state + ':' + stage;
        if (spoken !== key) {
            spoken = key;
            live.textContent = text.title + (text.body && now.state !== 'offline' ? '. ' + text.body : '');
        }
    }

    function fail(step) {
        if (left || now.state === 'failed') {
            return;
        }
        now = { step: step || now.step, state: 'failed', name: now.name, since: performance.now() };
        // Its words point at the steps.
        open = open || now.step !== 'files';
        render();
    }

    function onStep(event) {
        var detail = (event && event.detail) || {};
        if (left || now.state === 'failed') {
            return;
        }
        started = true;
        if (detail.state === 'failed' && !detail.offline) {
            return fail(STEPS.indexOf(detail.step) > 0 ? detail.step : now.step);
        }
        if (detail.total !== undefined) {
            counts.total = detail.total;
            counts.done = detail.done || 0;
        }
        var step = STEPS.indexOf(detail.step) > -1 ? detail.step : now.step;
        // A signed-out visitor has no account to wait for: what is left is the page.
        if (!boot.user && (step === 'account' || step === 'workspace')) {
            step = 'page';
        }
        var offline = detail.offline === true;
        var isNew = step !== now.step || detail.name !== now.name || offline !== (now.state === 'offline');
        now = {
            step: step,
            state: offline ? 'offline' : 'now',
            name: detail.name,
            since: isNew ? performance.now() : now.since,
            until: performance.now() + (detail.retryIn || 0),
            reload: detail.reload === true,
        };
        if (offline && now.reload) {
            timers.push(setTimeout(reload, detail.retryIn));
        }
        render();
    }

    // The scripts of the page itself. One that does not arrive, or whose checksum does not
    // match, means the console cannot start. Those extensions add are their loader's to deal with.
    function onFile(event) {
        var file = event.target;
        if (!file || !file.tagName) {
            return;
        }
        var isOurs = (file.tagName === 'SCRIPT' && file.isFleetbaseStart) || (file.tagName === 'LINK' && file.rel === 'stylesheet');
        if (!isOurs || started) {
            return;
        }
        if (event.type === 'error') {
            if (file.tagName === 'SCRIPT') {
                fail('files');
            }
        } else {
            counts.files++;
            if (open) {
                render();
            }
        }
    }

    function onError(event) {
        lastError = event.error || event.message || lastError;
    }

    // Everything has run and the console never reported a step: it stopped on an error.
    function onLoad() {
        timers.push(
            setTimeout(function () {
                if (!started && lastError) {
                    fail('module');
                }
            }, 3000)
        );
    }

    /**
     * Takes the start screen away: it stops catching clicks at once and fades out.
     */
    boot.leave = function () {
        if (left) {
            return;
        }
        var talked = stage > 0;
        left = true;
        timers.forEach(clearTimeout);
        clearInterval(boot.tick);
        w.removeEventListener('fleetbase:boot', onStep);
        w.removeEventListener('error', onError);
        d.removeEventListener('load', onFile, true);
        d.removeEventListener('error', onFile, true);
        if (live) {
            live.textContent = talked ? say('ready', { page: pageName.charAt(0).toUpperCase() + pageName.slice(1) }) : '';
            setTimeout(function () {
                live.remove();
            }, 3000);
        }
        var gone = function () {
            root.remove();
            d.documentElement.removeAttribute('data-boot-theme');
            setTimeout(function () {
                d.documentElement.removeAttribute('data-booting');
            }, 500);
        };
        if (!root.classList.contains('is-drawn') || w.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            return gone();
        }
        root.classList.add('is-leaving');
        setTimeout(gone, 160);
    };

    if (!root) {
        boot.leave = null;
        return;
    }

    try {
        root.classList.add('is-drawn');
        // Inline styles may be blocked on their own: without them, keep the plain message.
        if (w.getComputedStyle(root).position !== 'fixed') {
            throw new Error('no styles');
        }
        draw();
        d.documentElement.setAttribute('data-booting', '');
        live = el('div', 'boot-sr');
        live.setAttribute('role', 'status');
        root.parentNode.insertBefore(live, root.nextSibling);

        // From here, not from the request: a slow first answer is not this start being slow.
        [1200, 5000, 15000].forEach(function (at, index) {
            timers.push(
                setTimeout(function () {
                    stage = index + 1;
                    root.classList.add('is-slow');
                    render();
                }, at)
            );
        });
        boot.tick = setInterval(function () {
            if (stage === 3 || now.state === 'offline') {
                render();
            }
        }, 1000);
        w.addEventListener('fleetbase:boot', onStep);
        w.addEventListener('error', onError);
        w.addEventListener('load', onLoad);
        d.addEventListener('load', onFile, true);
        d.addEventListener('error', onFile, true);
        boot.drawn = true;
        if (boot.held && d.readyState === 'loading') {
            holdScripts();
        }
    } catch (error) {
        boot.error = error;
        d.documentElement.removeAttribute('data-booting');
        root.classList.remove('is-drawn', 'is-auth');
        [].slice.call(root.querySelectorAll('.boot-desk,.boot-note')).forEach(function (part) {
            part.remove();
        });
    }
})(window, document);
