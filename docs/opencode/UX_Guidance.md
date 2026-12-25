
# Objective: Please update the UX across the application to follow the below styles/CSS

---
## 1. Structural & Layout Breakdown
The interface uses a full-viewport (`100vh`) CSS Grid or Flexbox shell divided into a persistent left sidebar, a top header bar, a central task table, and a right-hand detail inspector drawer.

```text
+-------------------------------------------------------------------------+

| [Logo/Org]   | [Breadcrumbs]      [Search Input]        [+ New feature] |
+--------------+-----------------------------------+----------------------+

|              | Q3 Plan ★               Share ... | Properties           |
| Home         | Overview | Tasks [15]             |  Progress: Ongoing   |
| Inbox        |-----------------------------------+  Category: API Docs  |
| Saved items  | Feature      | Progress | Urgency |  ...                 |
|              |--------------|----------|---------|----------------------|
| Workspace    | ☑ TSK-8 ...  | Ongoing  | Mod...  | Tags                 |
|  My tasks    |   ○ TSK-20   | Compl... | Crit... |  [Features] [Bugs]   |
|  Projects    |     ○ TSK-22 | In rev.. | Minor   |----------------------|
|  ...         |   ○ TSK-6    | Ongoing  | Mod...  | Attachments          |
|              | ...          | ...      | ...     |  Client_Proposal.xls |
| Your channels|              |          |         |----------------------|
|  # Engineer..|              |          |         | Discussion           |
|   Docs       |              |          |         |  David Lee...        |
|   Teams      |              |          |         |  Priya Sharma...     |
|              |              |          |         |                      |
| [Trial Card] |              |          |         |                      |
| Settings     |              |          |         | [Write a comment]    |
+--------------+-----------------------------------+----------------------+
```

### A. Left Navigation Sidebar (`~200px–220px` fixed width)
* **Background:** Light cool gray (`#F7F8FA`), separated from the main canvas by a `1px solid #E5E7EB` right border.
* **Workspace Switcher (Top):** Dark circular avatar badge (`#111827`) with white letter "C", bold title **"Atlas, Inc"**, and muted status subtitle `"Syncing up"` (`11px`, `#6B7280`).
* **Primary Links:** Vertical stack (`Home`, `Inbox`, `Saved items`) with `16px` outline/duotone icons and `13px` medium-weight text (`#374151`).
* **Collapsible Sections (`Workspace` & `Your channels`):** Uppercase/muted section headers (`11px`, `#9CA3AF`) with chevron toggles. Active channel (`# Engineering`) is expanded with indented sub-items (`Docs`, `Teams`, `Initiatives`, `Active sprint`), while `# Design` and `# Marketing` are collapsed.
* **Bottom Utility Area:**
  * **Trial Promo Card:** Soft lavender/indigo surface (`#EEF2FF`), `8px` border-radius, `12px` padding. Contains `11px` muted text (*"There are 6 days left in your trial..."*) and a full-width white button (`#FFFFFF`, `1px solid #D1D5DB`, `6px` radius) labeled **"Upgrade"**.
  * **Footer Links:** `Settings` and `Help & support` anchored at the bottom.

### B. Top Navigation Header (`~52px` height)
* **Background:** Pure white (`#FFFFFF`) with a `1px solid #E5E7EB` bottom border.
* **Left:** Breadcrumb trail (`Overview` / `Projects` / `Q3 Plan`) using `13px` text; active item (`Q3 Plan`) is darker (`#111827`) with a small purple icon.
* **Center:** Global search bar (`~260px` width, `32px` height, `#F3F4F6` background, `6px` radius) with a magnifying glass icon and placeholder `"Find feature"`.
* **Right:** Primary CTA button (**`+ New feature`**) in vibrant indigo/periwinkle (`#6366F1`), white text (`13px`, `font-weight: 500`), `6px` border-radius, alongside a sidebar-toggle icon button on the far right.

### C. Main Content Canvas (Fluid `1fr` width)
* **Background:** Pure white (`#FFFFFF`).
* **View Header:**
  * Title row: Project icon, bold heading **"Q3 Plan"** (`16px`, `#111827`), yellow star favorite icon (`#FACC15`), and right-aligned `"Share"` action + overflow menu (`...`).
  * Tab bar: Horizontal tabs (`Overview`, `Tasks 15`) with a bottom border (`1px solid #E5E7EB`). The active `Tasks` tab features a `2px` solid dark/indigo bottom indicator and a gray pill counter (`15`).
* **Hierarchical Task Table:**
  * **Column Headers:** `Feature` (flex-grow), `Progress` (`~130px`), `Urgency` (`~110px`), `Assigned to` (`~100px`) in `12px` muted gray (`#6B7280`).
  * **Row Styling:** `44px` height, `1px solid #F3F4F6` bottom dividers, generous horizontal padding.
  * **Tree Indentation:** Demonstrates 3 levels of nested sub-tasks via progressive `padding-left` (`16px` -> `40px` -> `64px`):
    * *Level 1:* `TSK-8 Improve Navigation & Menu Organization`
    * *Level 2:* `TSK-20 Enhance Search Functionality` (includes a comment bubble icon + count `6`)
    * *Level 3:* `TSK-22 Dark Mode Implementation`
  * **Row Elements:**
    * **Completion Checkbox:** `16px` circular toggle—either empty (`1.5px solid #D1D5DB`) or filled purple (`#7C3AED`) with a white checkmark.
    * **Task ID & Title:** Monospace/muted ID (`TSK-8`, `#9CA3AF`) followed by semi-bold task title (`#1F2937`).
    * **Progress Statuses:** Icon + label pairs—`Ongoing` (dashed spinner icon), `Completed` (green filled circle check `#22C55E`), `In review` (blue half-circle `#3B82F6`), `Pending` (gray clock/circle `#9CA3AF`).
    * **Urgency Indicators:** Signal-bar icons + text—`Critical` (3 red/orange bars `#EF4444`), `Moderate` (2 amber bars `#F59E0B`), `Minor` (1 blue/teal bar `#38BDF8`).
    * **Assignees:** `22px` circular user avatars (single or overlapping stack with `-4px` negative margin).

### D. Right Properties & Activity Inspector (`~300px–320px` fixed width)
* **Background:** Off-white/light gray (`#FAFAFA`), separated by a `1px solid #E5E7EB` left border.
* **Properties Key-Value Grid:** Two-column layout (`100px` label column in `#6B7280`, `1fr` value column in `#111827`, `12px–13px` font size, `10px` vertical row gap):
  * `Progress`: Ongoing
  * `Category`: API Documentation
  * `Task owner`: Priya (with mini avatar)
  * `Urgency`: Critical
  * `Department`: Engineering
  * `Date added`: March 15, 2025
  * `Deadline`: May 15, 2025
* **Tags Section:** Horizontal flex wrap (`6px` gap) with pastel pill badges (`border-radius: 4px`, `padding: 2px 8px`, `11px` font):
  * `Features` (Soft blue bg `#DBEAFE`, blue text `#1D4ED8`)
  * `Bugs` (Soft red/pink bg `#FEE2E2`, red text `#B91C1C`)
  * `Improvements` (Soft green bg `#DCFCE7`, green text `#15803D`)
* **Attachments Section:** Vertical stack of file items (`Client_Proposal.xls` • `4 MB`, `PRD.docx` • `Google Docs`) with `28px` square light-gray file-type icon containers.
* **Discussion & Comment Input:**
  * Chronological comment feed showing avatar, bold author name (`David Lee`, `Priya Sharma`), and `12px` body text (`#4B5563`).
  * Pinned at the bottom: White text input box (`"Write a comment"`, `1px solid #E5E7EB`, `6px` radius, `36px` height).

---

## 2. Design Tokens & CSS Specifications

| Token Category | CSS Value / Specification |
| :--- | :--- |
| **Font Family** | `'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif` |
| **Typography Scale** | Page Title: `16px / 600` • Body/Table: `13px / 400–500` • Metadata/Headers: `11px–12px / 500` |
| **Surface Colors** | Canvas: `#FFFFFF` • Left Sidebar: `#F7F8FA` • Right Panel: `#FAFAFA` • Search Input: `#F3F4F6` |
| **Brand & Accent** | Primary Button: `#6366F1` (Indigo 500) • Checked Checkbox: `#7C3AED` (Violet 600) |
| **Text Colors** | Primary: `#111827` • Secondary: `#4B5563` • Muted/IDs: `#9CA3AF` |
| **Borders & Dividers** | Panel Dividers: `1px solid #E5E7EB` • Table Row Dividers: `1px solid #F3F4F6` |
| **Border Radii** | Buttons & Inputs: `6px` • Promo Card: `8px` • Status/Tag Pills: `4px` to `9999px` (full pill) |
