# Phase 2 architecture decisions

## ADR-1: Attribute handlers use a staged Unit of Work

Status: accepted.

`AttributeHandler.apply` receives the target element, parsed value, document,
and current `UnitOfWork`. It may update several rows but cannot commit.
`AttributeWriter` commits once and records one event. A thrown error rolls the
whole unit back. If multiple handlers claim the same shape and attribute, the
command is refused rather than resolved by hidden ordering.

Consequences: authors can edit composites through the public model while one
`set` remains one undo unit and failed partial writes are impossible.

## ADR-2: Malformed boxes reject the whole read

Status: accepted.

When Box is active, every `g[data-kind="box"]` must directly own a
`<id>-rect` rectangle and an `<id>-label` text element with a text child.
Validation runs on the parsed tree before the store is replaced.

Consequences: malformed SVG never becomes a partial virtual box, and a failed
read preserves the previous document and history. Without Box, the marker group
keeps ordinary group behavior.

## ADR-3: Dirty rows compare MVCC version IDs

Status: accepted.

The persisted baseline is a commit ID. A row is dirty when its current visible
version differs from that row in the persisted snapshot. A direct text child is
included because it supplies visible row content. There is no string comparison
and no recursive ancestor propagation.

Consequences: new nodes are dirty immediately, undo to the persisted point
removes `*`, redo restores it, and unrelated ancestors stay clean.

## ADR-4: Both assemblies share a staged registration path

Status: accepted.

Code assembly calls `PluginHost.install`. Config assembly imports a module,
reads its package contribution manifest, creates the same
`PluginDefinition`, and calls the same install method. Activation uses a draft
registry. Mismatch, activation exceptions, and duplicates discard the draft
while preserving earlier plugins. Duplicate checks include conflicts within
the draft itself, so one activation cannot commit its first registration and
fail part-way through its second.

Consequences: configuration cannot bypass validation, a broken plugin does not
prevent startup, and equivalent plugin sets produce byte-identical output.
