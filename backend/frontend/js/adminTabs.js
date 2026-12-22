/**
 * Pestañas del panel. La activa va en la dirección (`admin.html#archivo`) para poder recargar o
 * enlazar una sección. `onShow(nombre)` se llama cada vez que se abre una.
 */
export const createTabs = ({ tabList, onShow = () => {} }) => {
    const tabs = Array.from(tabList.querySelectorAll('[role="tab"]'));
    const nameOf = (tab) => tab.dataset.tab;
    const findTab = (name) => tabs.find((tab) => nameOf(tab) === name);

    const show = (name, { focus = false } = {}) => {
        const active = findTab(name) || tabs[0];
        tabs.forEach((tab) => {
            const isActive = tab === active;
            tab.setAttribute('aria-selected', String(isActive));
            tab.tabIndex = isActive ? 0 : -1;
            document.getElementById(tab.getAttribute('aria-controls')).hidden = !isActive;
        });
        if (focus) {
            active.focus();
        }
        if (window.location.hash !== `#${nameOf(active)}` && (window.location.hash || active !== tabs[0])) {
            window.history.replaceState(null, '', `#${nameOf(active)}`);
        }
        onShow(nameOf(active));
    };

    tabs.forEach((tab) => tab.addEventListener('click', () => show(nameOf(tab))));
    tabList.addEventListener('keydown', (event) => {
        const index = tabs.indexOf(document.activeElement);
        const target = {
            ArrowRight: (index + 1) % tabs.length,
            ArrowLeft: (index - 1 + tabs.length) % tabs.length,
            Home: 0,
            End: tabs.length - 1
        }[event.key];
        if (index >= 0 && target !== undefined) {
            event.preventDefault();
            show(nameOf(tabs[target]), { focus: true });
        }
    });
    window.addEventListener('hashchange', () => show(window.location.hash.slice(1)));

    return { show, showFromAddress: () => show(window.location.hash.slice(1)) };
};
