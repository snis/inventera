// Execute the rendered page script with controlled AJAX completions and timers.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function page() {
    const handlers = {};
    const requests = [];
    const elements = new Map();
    const timers = new Map();
    let nextTimerId = 1;
    const document = {};

    function $(key) {
        key = key === document ? 'document' : key;
        if (!elements.has(key)) {
            const attrs = {'data-version': '1', 'data-original': '2'};
            if (key === '#btn-undo-1') {
                attrs.hidden = 'hidden';
            }
            const state = {
                value: '2',
                attrs,
                classes: new Set(['is-dirty']),
                text: ''
            };
            const element = {
                state,
                ready(fn) { fn(); return this; },
                each() { return this; },
                click(fn) { handlers[key] = fn; return this; },
                on(events, fn) { handlers[key] = fn; return this; },
                data() { return 1; },
                val(value) { if (value === undefined) return state.value; state.value = String(value); return this; },
                attr(name, value) {
                    if (value === undefined) return state.attrs[name];
                    state.attrs[name] = value;
                    return this;
                },
                removeAttr(name) { delete state.attrs[name]; return this; },
                css() { return this; },
                addClass(name) { state.classes.add(name); return this; },
                removeClass(name) { state.classes.delete(name); return this; },
                text(value) { if (value === undefined) return state.text; state.text = String(value); return this; },
                find() { return this; }
            };
            elements.set(key, element);
        }
        return elements.get(key);
    }

    $.ajax = request => requests.push(request);

    function fakeSetTimeout(fn) {
        const id = nextTimerId++;
        timers.set(id, fn);
        return id;
    }

    function fakeClearTimeout(id) {
        timers.delete(id);
    }

    vm.runInNewContext(fs.readFileSync(process.argv[2], 'utf8'), {
        $,
        document,
        console,
        alert() {},
        setTimeout: fakeSetTimeout,
        clearTimeout: fakeClearTimeout,
        localStorage: {getItem() { return null; }}
    });

    return {
        $, requests,
        click() { handlers['.btn-save'].call('save', {preventDefault() {}}); },
        plus() { handlers['.btn-plus'].call('plus', {stopPropagation() {}}); },
        minus() { handlers['.btn-minus'].call('minus', {stopPropagation() {}}); },
        undo() { handlers['.btn-row-undo'].call('undo', {preventDefault() {}}); },
        edit(value) { $('#qty-input-1').val(value); handlers['.input-qty'].call('input'); },
        flushTimers() {
            const pending = Array.from(timers.entries());
            timers.clear();
            for (const [, fn] of pending) {
                fn();
            }
        },
        dirty() { return $('#btn-save-1').state.classes.has('is-dirty'); },
        undoVisible() { return !('hidden' in $('#btn-undo-1').state.attrs); }
    };
}

const reply = (quantity, version) => ({
    status: 'success', item_id: 1, new_quantity: quantity, version,
    warning_color: 'green', row_color: 'green'
});

// Rapid saves are serialized and the queued save uses the acknowledged version.
const queued = page();
queued.click();
queued.edit('3');
queued.click();
assert.equal(queued.requests.length, 1);
queued.requests[0].success(reply('2', 2));
assert.equal(queued.requests.length, 2);
assert.equal(queued.requests[1].data.new_quantity, '3');
assert.equal(queued.requests[1].data.version, 2);
assert.equal(queued.dirty(), true);
queued.requests[1].success(reply('3', 3));
assert.equal(queued.dirty(), false);

// Editing without another save click must remain visibly unsaved after an old reply.
const edited = page();
edited.click();
edited.edit('3');
edited.requests[0].success(reply('2', 2));
assert.equal(edited.requests.length, 1);
assert.equal(edited.dirty(), true);

// A conflict must leave the edit unsaved and discard queued attempts with a stale version.
const conflict = page();
conflict.click();
conflict.edit('3');
conflict.click();
conflict.requests[0].error({responseJSON: {message: 'Conflict'}});
assert.equal(conflict.requests.length, 1);
assert.equal(conflict.dirty(), true);
assert.equal(conflict.$('#item-row-1').attr('data-version'), '1');

// Row undo button starts hidden; clicking + increments and saves immediately, revealing undo.
const plusAuto = page();
assert.equal(plusAuto.undoVisible(), false);
plusAuto.plus();
assert.equal(plusAuto.$('#qty-input-1').val(), '3');
assert.equal(plusAuto.requests.length, 1);
assert.equal(plusAuto.requests[0].data.new_quantity, '3');
plusAuto.requests[0].success(reply('3', 2));
assert.equal(plusAuto.dirty(), false);
assert.equal(plusAuto.undoVisible(), true);

// Clicking - decrements and saves immediately.
plusAuto.minus();
assert.equal(plusAuto.$('#qty-input-1').val(), '2');
assert.equal(plusAuto.requests.length, 2);
assert.equal(plusAuto.requests[1].data.new_quantity, '2');
plusAuto.requests[1].success(reply('2', 3));
assert.equal(plusAuto.undoVisible(), true);

// Undoing twice steps back through the row's history and hides the undo button when empty.
plusAuto.undo();
assert.equal(plusAuto.$('#qty-input-1').val(), '3');
assert.equal(plusAuto.requests[2].data.new_quantity, '3');
assert.equal(plusAuto.undoVisible(), true);
plusAuto.requests[2].success(reply('3', 4));
assert.equal(plusAuto.undoVisible(), true);

plusAuto.undo();
assert.equal(plusAuto.$('#qty-input-1').val(), '2');
assert.equal(plusAuto.requests[3].data.new_quantity, '2');
assert.equal(plusAuto.undoVisible(), false);
plusAuto.requests[3].success(reply('2', 5));
assert.equal(plusAuto.undoVisible(), false);
assert.equal(plusAuto.dirty(), false);

// Typing a valid number schedules an auto-save; typing empty string does not save.
const typed = page();
typed.edit('');
typed.flushTimers();
assert.equal(typed.requests.length, 0);
typed.edit('5');
assert.equal(typed.requests.length, 0);
typed.flushTimers();
assert.equal(typed.requests.length, 1);
assert.equal(typed.requests[0].data.new_quantity, '5');
typed.requests[0].success(reply('5', 2));
assert.equal(typed.undoVisible(), true);

// Clicking row Undo restores previous quantity, updates data-original, and hides button.
typed.undo();
assert.equal(typed.$('#qty-input-1').val(), '2');
assert.equal(typed.requests.length, 2);
assert.equal(typed.requests[1].data.new_quantity, '2');
assert.equal(typed.undoVisible(), false);
typed.requests[1].success(reply('2', 3));
assert.equal(typed.$('#qty-input-1').attr('data-original'), '2');
assert.equal(typed.undoVisible(), false);
assert.equal(typed.dirty(), false);
