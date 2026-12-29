window.__ModuleLoader__.load({
  id: 'm-session-delete',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useEffect, useRef, useSyncExternalStore } = React;

    const DELETE_URL = 'api/m-session-delete/delete';

    // Shared confirmation state for the row button and the session-menu item.
    const deleteSessionStore = (() => {
      let current = null;
      const listeners = new Set();
      const emit = () => { for (const listener of [...listeners]) listener(); };
      const update = (next) => { current = next; emit(); };
      return {
        subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
        snapshot() { return current; },
        open(sessionId, title) { if (current?.busy) return; update({ sessionId, title: title || '', busy: false, error: null }); },
        close() { if (!current || current.busy) return; update(null); },
        set(patch) { if (current) update({ ...current, ...patch }); },
        finish() { update(null); },
      };
    })();

    const CSS = `
.msd-row-btn{all:unset;box-sizing:border-box;cursor:pointer;flex:none;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;margin:-4px;border-radius:4px;color:var(--dsw-alias-label-tertiary,#81858c)}
.msd-row-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06));color:var(--dsw-alias-state-error-primary,#ec1313)}
.msd-row-btn:focus-visible{outline:1.5px solid var(--dsw-alias-state-error-primary,#ec1313);outline-offset:1px}
.msd-menu-item{all:unset;box-sizing:border-box;cursor:pointer;display:flex;align-items:center;gap:6px;width:100%;height:34px;padding:6px 8px;border-radius:12px;font-size:13px;line-height:20px;color:var(--dsw-alias-label-primary,#0f1115)}
.msd-menu-item:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.msd-menu-item:focus-visible{outline:1.5px solid var(--dsw-alias-label-tertiary,#81858c);outline-offset:-1px}
.msd-dialog{box-sizing:border-box;width:min(440px,calc(100vw - 32px));max-width:none;max-height:calc(100dvh - 32px);padding:0;border:.5px solid var(--dsw-alias-border-l2,rgba(0,0,0,.1));border-radius:12px;background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary,rgb(15,17,21));font-family:var(--dsw-font-family,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei","Helvetica Neue",Helvetica,Arial,sans-serif);font-size:14px;line-height:24px;overflow:auto;box-shadow:0 12px 32px -12px rgba(0,0,0,.24)}
.msd-dialog::backdrop{background:#0005}
.msd-dialog[open]{display:flex;flex-direction:column}
.msd-dialog-head{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:14px 16px 12px 20px;border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(0,0,0,.1))}
.msd-dialog-head strong{font-size:15px;line-height:24px;font-weight:600}
.msd-icon-btn{all:unset;box-sizing:border-box;cursor:pointer;flex:none;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:6px;color:var(--dsw-alias-label-secondary,#81858c)}
.msd-icon-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06));color:var(--dsw-alias-label-primary,#0f1115)}
.msd-icon-btn:focus-visible{outline:1.5px solid var(--dsw-alias-border-l4,rgba(0,0,0,.16));outline-offset:1px}
.msd-dialog-body{display:flex;flex-direction:column;gap:8px;padding:16px 20px 4px}
.msd-lead{margin:0;font-size:14px;line-height:22px;font-weight:500}
.msd-hint{margin:0;font-size:13px;line-height:20px;color:var(--dsw-alias-label-tertiary,#81858c)}
.msd-error{margin:8px 0 0;font-size:13px;line-height:20px;color:var(--dsw-alias-state-error-primary,#ec1313)}
.msd-actions{display:flex;justify-content:flex-end;gap:8px;padding:16px 20px}
.msd-btn{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;height:32px;padding:0 14px;border-radius:8px;border:.5px solid var(--dsw-alias-border-l3,rgba(0,0,0,.12));background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary,#0f1115);font-size:14px;font-weight:500;line-height:1;cursor:pointer;white-space:nowrap}
.msd-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.msd-btn:focus-visible{outline:2px solid var(--dsw-alias-border-l4,rgba(0,0,0,.16));outline-offset:2px}
.msd-btn:disabled{opacity:.5;cursor:default}
.msd-btn-danger{background:var(--dsw-alias-state-error-primary,#ec1313);border-color:var(--dsw-alias-state-error-primary,#ec1313);color:#fff}
.msd-btn-danger:hover{filter:brightness(.94)}
`;

    function TrashIcon() {
      return h('svg', { width: 14, height: 14, 'data-icon': 'dsw-icon-trash-outline-regular', 'aria-hidden': true },
        h('use', { href: '#dsw-icon-trash-outline-regular' }));
    }

    function CloseIcon() {
      return h('svg', { width: 16, height: 16, 'data-icon': 'dsw-icon-close-outline-regular', 'aria-hidden': true },
        h('use', { href: '#dsw-icon-close-outline-regular' }));
    }

    function DeleteSessionRowButton({ sessionId, displayTitle }) {
      return h('button', {
        type: 'button',
        className: 'msd-row-btn',
        'aria-label': '删除会话',
        title: '删除会话',
        onClick: (event) => { event.preventDefault(); event.stopPropagation(); deleteSessionStore.open(sessionId, displayTitle); },
      }, h(TrashIcon, null));
    }

    function DeleteSessionMenuItem({ sessionId, displayTitle, useMenuOpenState }) {
      const menu = typeof useMenuOpenState === 'function' ? useMenuOpenState() : [false, () => {}];
      const setMenuOpen = menu[1];
      return h('button', {
        type: 'button',
        role: 'menuitem',
        className: 'msd-menu-item',
        onClick: () => { setMenuOpen(false); deleteSessionStore.open(sessionId, displayTitle); },
      }, '删除会话');
    }

    function SessionDeleteDialogHost() {
      const request = useSyncExternalStore(deleteSessionStore.subscribe, deleteSessionStore.snapshot, deleteSessionStore.snapshot);
      const dialogRef = useRef(null);
      const open = Boolean(request);
      useEffect(() => {
        if (!open) return undefined;
        const previous = document.activeElement;
        const dialog = dialogRef.current;
        if (dialog && !dialog.open) dialog.showModal();
        return () => { if (previous && previous.isConnected) previous.focus(); };
      }, [open]);
      if (!request) return null;
      const busy = Boolean(request.busy);
      const close = () => { if (!busy) deleteSessionStore.close(); };
      const confirm = async () => {
        if (busy) return;
        const sessionId = request.sessionId;
        deleteSessionStore.set({ busy: true, error: null });
        try {
          const response = await fetch(DELETE_URL, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ sessionId }),
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok || data.error) throw new Error(data.error || `HTTP ${response.status}`);
          deleteSessionStore.finish();
        } catch (error) {
          deleteSessionStore.set({ busy: false, error: String(error?.message ?? error) });
        }
      };
      return h('dialog', {
        ref: dialogRef,
        className: 'msd-dialog',
        'aria-label': '删除会话',
        onCancel: (event) => { event.preventDefault(); close(); },
        onClick: (event) => { if (event.target === event.currentTarget) close(); },
      },
        h('header', { className: 'msd-dialog-head' },
          h('strong', null, '删除会话'),
          h('button', { type: 'button', className: 'msd-icon-btn', 'aria-label': '关闭删除会话', title: '关闭', onClick: close }, h(CloseIcon, null))),
        h('div', { className: 'msd-dialog-body' },
          h('p', { className: 'msd-lead' }, request.title ? `删除「${request.title}」的对话内容？` : '删除这个会话的对话内容？'),
          h('p', { className: 'msd-hint' }, '会从本机永久删除该会话及其子代理/侧会话的记录，并清理工作区、归档与置顶引用，不走归档；删除后无法恢复。'),
          request.error ? h('p', { className: 'msd-error', role: 'alert' }, request.error) : null),
        h('div', { className: 'msd-actions' },
          h('button', { type: 'button', className: 'msd-btn', disabled: busy, onClick: close }, '取消'),
          h('button', { type: 'button', className: 'msd-btn msd-btn-danger', disabled: busy, onClick: confirm }, busy ? '正在删除…' : '删除')));
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.effect(() => {
          const style = document.createElement('style');
          style.setAttribute('data-m-session-delete', '');
          style.textContent = CSS;
          document.head.appendChild(style);
          return () => style.remove();
        }, 'm-session-delete: styles');

        ctx.effect(() => ctx.slots.inject('sidebar.workspaces.session.row.action', () => ctx.slots.register(
          { name: 'sidebar.workspaces.session.row.action', id: 'm-session-delete-row', order: 300 },
          DeleteSessionRowButton,
        )), 'm-session-delete: row action');

        ctx.effect(() => ctx.slots.inject('sidebar.workspaces.session.menu.item', () => ctx.slots.register(
          { name: 'sidebar.workspaces.session.menu.item', id: 'm-session-delete-menu', order: 600 },
          DeleteSessionMenuItem,
        )), 'm-session-delete: menu item');

        ctx.effect(() => ctx.slots.inject('shell.overlay', () => ctx.slots.register(
          { name: 'shell.overlay', id: 'm-session-delete-dialog', order: 61 },
          SessionDeleteDialogHost,
        )), 'm-session-delete: dialog');
      },
    };
  },
});
