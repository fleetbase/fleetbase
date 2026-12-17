/**
 * The moderation actions of an organization (OR1 row menu, OS1 header "Moderate"):
 * the same list in both places. Each item names the capability its endpoint
 * needs; an action whose capability the server lacks is disabled with a note.
 * `legacy` actions run against an endpoint that exists today.
 */
export const ORGANIZATION_ACTIONS = [
    { id: 'open', label: 'Open sheet', icon: 'eye', always: true, inSheet: false },
    { id: 'impersonate', label: 'Impersonate owner', icon: 'right-to-bracket', capability: 'impersonation', legacy: true },
    { id: 'plan', label: 'Change plan and limits', icon: 'star', capability: 'org_limits' },
    { id: 'transfer', label: 'Transfer ownership', icon: 'crown', always: true },
    { id: 'suspend', label: 'Suspend…', icon: 'pause', danger: true, capability: 'org_moderation', legacy: true, when: (status) => status.key !== 'suspended' && status.key !== 'archived' },
    { id: 'unsuspend', label: 'Restore…', icon: 'play', capability: 'org_moderation', legacy: true, when: (status) => status.key === 'suspended' },
    { id: 'archive', label: 'Archive…', icon: 'box-archive', danger: true, hint: '30-day purge', capability: 'org_archive', when: (status) => status.key !== 'archived' },
    { id: 'restore', label: 'Restore from archive…', icon: 'box-open', capability: 'org_archive', when: (status) => status.key === 'archived' },
];

/** `[{ id, label, icon, danger, hint, disabled, note }]` for this organization and server. */
export function organizationActions(status, capabilities, { inSheet = false } = {}) {
    return ORGANIZATION_ACTIONS.filter((item) => !(inSheet && item.inSheet === false))
        .filter((item) => !item.when || item.when(status))
        .map((item) => {
            const available = item.always || item.legacy || capabilities.has(item.capability);
            return {
                ...item,
                disabled: !available,
                note: available ? null : capabilities.note(item.capability),
                isLegacy: Boolean(item.legacy && !capabilities.has(item.capability)),
            };
        });
}
