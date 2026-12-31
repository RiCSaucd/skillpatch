# release-skill-patch

## Purpose

skillpatch keeps repository agent skills aligned with a release. When a tag is published, it turns the previous-to-new diff into a draft pull request that revises or deletes only the skill lines that diff proves stale.

## Requirements

### Requirement: Release range from tags
The action SHALL diff the previous release tag against the tag that triggered the run, using a three-dot git diff, unless `from` and `to` are passed explicitly.

#### Scenario: Tag push uses the previous tag
- **WHEN** the workflow runs on tag `v1.5.0` and the previous tag is `v1.4.0`
- **THEN** the diff range is `v1.4.0...v1.5.0`

#### Scenario: Missing previous tag fails clearly
- **WHEN** no previous tag exists and `from` is empty
- **THEN** the run fails and names the `from` input

### Requirement: Evidence is paths, symbols, and flags
The matcher SHALL treat a skill line as stale only when it contains a deleted or renamed path, a removed or uniquely renamed defined symbol, or a removed or uniquely renamed CLI flag shown in the diff.

#### Scenario: Modified file with a surviving symbol
- **WHEN** a file changes and a defined symbol in that file keeps the same name
- **THEN** skill lines that only mention that symbol, or the path that still exists, are not edited

#### Scenario: Unique rename substitutes the token
- **WHEN** the diff shows one removed definition and one added definition under a new name for that symbol
- **THEN** skill lines that name the old symbol are revised to the new name

#### Scenario: Ambiguous replacement is not guessed
- **WHEN** a removed symbol does not have exactly one replacement name
- **THEN** lines that name the old symbol are deleted and no guessed identifier is written

### Requirement: Untouched sections stay byte-identical
The applier SHALL leave every unedited line unchanged in order, and SHALL keep every SKILL.md section that contains no stale line as a contiguous copy of the original.

#### Scenario: Sibling section survives a deletion
- **WHEN** one section contains a deleted line and the next section contains none
- **THEN** the next section's lines match the original exactly and in order

#### Scenario: Skill with no evidence is absent from the plan
- **WHEN** a SKILL.md names no changed path, symbol, or flag
- **THEN** that file is not part of the patch plan or the pull request files

### Requirement: Scripts follow the same rules
The matcher SHALL apply the same evidence rules to script files inside a skill directory as it applies to SKILL.md.

#### Scenario: Script line with a renamed symbol
- **WHEN** a skill script names a renamed symbol and a neighboring line names a surviving symbol
- **THEN** only the stale line is revised

### Requirement: Draft pull request cites hunks
The action SHALL open a draft pull request whose body cites the hunk headers that prove each edit, and SHALL refuse to open a pull request that is not a draft.

#### Scenario: Stale lines produce a draft
- **WHEN** the plan contains at least one edit and dry-run is false
- **THEN** the created pull request is a draft, the branch is `skillpatch/<tag>`, and the body contains the hunk headers

#### Scenario: No stale lines opens nothing
- **WHEN** the plan has no edits
- **THEN** no branch is pushed and no pull request is opened

### Requirement: Dry run does not publish
The action SHALL report the plan and skip branch creation, commit, push, and pull request creation when dry-run is true.

#### Scenario: Dry run on a stale skill
- **WHEN** dry-run is true and the plan has edits
- **THEN** no pull request is created and the plan is still reported
