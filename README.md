# Paper Bridge

Paste an arXiv link, an IEEE Xplore link, or a DOI into Obsidian to create a reading note. Paper Bridge saves the abstract, PDF, and main figure when available. Highlight passages in the PDF, write Markdown notes, and find them again across papers by tag or color. Basic imports and local PDF annotations work without an API key.

**New in 0.3.2** · Hover over a linked figure or table number to see the original figure or table while you read.

[Annotate a PDF](#annotate-a-pdf) · [Pin a note](#pin-a-note) · [Preview figures and tables](#preview-figures-and-tables) · [Keyboard shortcuts](#keyboard-shortcuts) · [Find a passage across papers](#find-a-passage-across-papers) · [Table layout](#table-layout)

[中文使用说明](https://github.com/BIT-Penry/Paper-Bridge/blob/main/README.zh-CN.md) · [Release notes](https://github.com/BIT-Penry/Paper-Bridge/releases/latest) · [Report an issue](https://github.com/BIT-Penry/Paper-Bridge/issues)

![Paper Bridge import dialog showing a link field and the Quick Read and Deep Read templates](https://raw.githubusercontent.com/BIT-Penry/Paper-Bridge/main/docs/images/import-paper.png)

## Install

In Obsidian desktop **1.15.0 or later**, open **Settings → Community plugins → Browse**, search for **Paper Bridge**, then select **Install** and **Enable**.

For manual installation, download the [plugin ZIP](https://github.com/BIT-Penry/Paper-Bridge/releases/latest/download/paper-bridge.zip), unzip it, and place the entire `paper-bridge` folder in your vault's `.obsidian/plugins/` directory. Reopen Obsidian and enable Paper Bridge in Community plugins.

## Import your first paper

1. Click the Paper Bridge icon in the left ribbon or search for **Paper Bridge** in the command palette and choose the paper import command. The screenshot above shows the Chinese interface.
2. Paste a paper link or DOI, such as `10.1109/LRA.2025.3546069`. Choose **Quick Read** to record the research question, contributions, assumptions, evidence, limitations, key equations, and related notes. Choose **Deep Read** for a closer look at the method, training, deployment, and reproduction.
3. Open the new note. The translated abstract (if enabled), original abstract, and main figure appear above the reading outline. Add your own tags as you read.

Each paper gets a folder named by year and title. Author affiliations (`工作单位`) are populated automatically from OpenAlex, Crossref, or arXiv HTML—and optionally from page-1 header/footnotes and Acknowledgments of the local PDF when an AI provider is enabled (existing values are never overwritten). You can also run **为已有论文笔记批量补全工作单位** from the command palette or Settings to backfill older notes in bulk. When available, the PDF is saved as `paper.pdf` and the main figure in `images/`. Importing a recognized DOI or arXiv ID again opens the existing note. Changing the reading depth property preserves what you have written.

<a id="read-and-annotate-pdfs"></a>

## Annotate a PDF

If you already use standalone Annotator, back up your annotations and disable it in this vault before enabling Paper Bridge. The two plugins keep separate settings.

1. Open a local PDF and select a passage. Click **笔记** or press **A** to write a Markdown note. Use **＋ 续选** first to combine separate passages in one note.
2. Choose a color, write your comment, and click the tags you want. The example uses **消融实验** (ablation study) and **待验证** (to verify).
3. Click **保存** to save. Hover over the marked passage to preview your comment, or click its card in the sidebar to expand or collapse it.

If the editor covers a sentence, drag the title bar out of the way. The editor grows as you type and scrolls internally for long notes. Drag an edge or corner to resize it. **回到批注旁** restores the default size and position. Common tags are always visible. Expand **推荐标签** for suggestions.

![Writing a note, widening the editor, choosing two tags and saving](https://raw.githubusercontent.com/BIT-Penry/Paper-Bridge/main/docs/images/annotate-pdf.gif)

## Pin a note

To check the method while reading the results, hover over the highlight and click the pin in the upper right. The note stays in place as you scroll through the PDF or click elsewhere.

- Drag the title bar to move the preview. Drag an edge or corner to resize it. Either action also pins the preview.
- Click the pin again to return to hover mode. Use the close button or press `Esc` to dismiss the preview.

![Pinning a note, moving and resizing it, then scrolling the paper underneath](https://raw.githubusercontent.com/BIT-Penry/Paper-Bridge/main/docs/images/pinned-note.gif)

## Preview figures and tables

When a paper refers to `Fig. 2` or `Table 1`, hold the pointer over the linked number. Paper Bridge crops the figure or table directly from the local PDF, preserving colors, formulas and column headings. Move the pointer away or press `Esc` to dismiss the preview. Click the number to jump to the original page.

The PDF needs an internal link and a recognizable caption. Scans, borderless tables and ambiguous layouts may have no preview. This feature works offline and requires no extra plugin.

**Check a reference.** Hover over a linked citation number in a PDF to preview a uniquely matched bibliography entry. Clicking the number still follows the PDF link. When Paper Bridge recognizes a supported DOI or arXiv ID, you can view the source, open an existing note, or bring up the import dialog. Hovering resolves references locally.

The demos use the plugin components with sample content and the Minimal theme in an offline preview. The plugin follows your vault’s fonts and colors.

By default, annotations for `paper.pdf` are stored together in `paper.pdf.annotations.md` next to the PDF. Keep both files when backing up a paper.

## Keyboard shortcuts

Select text in a PDF to bring up the annotation toolbar. Use the default shortcuts below while the toolbar is visible.

| Key | Action |
| --- | --- |
| `A` | Open the Markdown note editor for the selection. |
| `H` | Highlight the text. |
| `U` | Underline the text. |
| `W` | Add a wavy underline. |
| `S` | Cycle through highlight, underline, strikethrough, and wavy underline. |
| `1`–`6` | Apply the current style immediately in the color listed below. |
| `Shift+H` | Mark the selection and copy a link to the new annotation. |
| `Esc` | Dismiss the toolbar. |

**Color keys**

To underline an experiment in sky blue, press `S` until the toolbar shows an underline, then press `4`. Use the tags **仿真实验** (simulation) and **真机实验** (real-world experiment) individually or together.

| Key | Color | Category |
| --- | --- | --- |
| `1` | Coral red | Research background (研究现状) |
| `2` | Teal | Core idea (核心观点) |
| `3` | Deep blue | Technical details (技术细节) |
| `4` | Sky blue | Experiments (实验) |
| `5` | Purple | Limitations (局限性) |
| `6` | Green | Research ideas (研究启发) |

**Upgrading from 0.2.x.** Existing colors, quotes, comments and tags stay intact. Sky blue, formerly simulation, now means experiments. Coral red, formerly real-world experiments, now means research background. To keep the old distinction, tag earlier experiments and change real-world highlights to sky blue. The update makes no automatic edits to annotation files.

In the **note editor**, press `⌘+Enter` (macOS) or `Ctrl+Enter` (Windows/Linux) to save. Press `Esc` to close the editor.

To open the **annotation center**, press `⌘+P` (macOS) or `Ctrl+P` (Windows/Linux) and search for **打开论文批注中心** in the command palette.

## Find a passage across papers

Click the highlighter icon in the left ribbon or run **打开论文批注中心** (Open annotation center) from the command palette. Paper Bridge opens an existing note containing a `paper-annotation-center` block if your vault already has one, and creates `论文批注中心.md` in the vault root otherwise. You can also open that note directly in Reading view.

The PDF sidebar filters one paper. In the annotation center, use the colored bookmarks and tags on the left to filter across the vault. In narrow panes, choose a color from the dropdown above the results. Switch between **研究分类** (group by category) and **原文顺序** (source order) without losing your search or selected tags.

In this example, **消融实验** narrows six annotations to two. Adding **待验证** leaves just the one carrying **both tags**. Click **查看原文 ↗** to return to the marked sentence.

![Selecting two tags in the left column of the annotation center to narrow six annotations to one and return to the PDF](https://raw.githubusercontent.com/BIT-Penry/Paper-Bridge/main/docs/images/filter-annotations.gif)

Color and text filters stay active when you select **全部标签** to clear the tag filter. For an older paper note, run **为当前论文添加批注预览** to add its annotation preview.

Reading and tagging text-based local PDFs works offline. Optional OCR can download recognition assets from the Annotator GitHub releases.

## Table layout

[Download the optional Table Layout plugin 0.1.0](https://github.com/BIT-Penry/Paper-Bridge/releases/download/0.3.2/research-table-layout-0.1.0.zip). Unzip it, copy the `research-table-layout` folder into your vault’s `.obsidian/plugins/` directory, reopen Obsidian and enable **表格排版** separately.

- In Markdown Live Preview, Reading view or the annotation editor, drag a border to set column width or row height. Double-click a border to fit a column to its contents or reset a row to automatic height.
- Right-click a cell to align a cell, selection, row, column or table. The nine positions combine horizontal and vertical alignment. Use `Shift` + right-click for the original menu.
- Layouts are stored in the companion’s vault-local settings. The Markdown stays unchanged. Include the plugin data when moving layouts between devices.

## Use your own Markdown template

Create a regular note in your vault with the headings, tables, or checklists you want in each new paper note. For example:

```markdown
## Reproduction checklist

- [ ] Identify the figure or table to reproduce.
- [ ] Record the code and dataset versions.

## Differences from the published results
```

In **Settings → Paper Bridge**, find the custom reading templates under import settings, add the note, and optionally set it as the default. At import time, Paper Bridge inserts the latest template body after the abstracts and figure, skipping its YAML properties. Edits apply to future imports. If you move or rename the template file, register its new path.

## Translate abstracts and generate AI overviews

Translation and AI overview generation are optional and start turned off. In the Paper Bridge settings, choose a provider or enter a custom OpenAI-compatible endpoint. Enter the base URL and API key, then fetch the model list or type a model name. Select the verify-and-enable button to test the connection with a sample sentence. You can also translate an existing paper's abstract or run the AI overview command from the command palette.

When enabled, the selected provider receives the original abstract (for translation) or extracted PDF body text (for the full-text overview, which uses more tokens) and may charge for the request. The key is stored in Obsidian's keychain on the current device. If translation or overview generation fails, the reading note is still created.

## PDFs and figures

Paper Bridge checks the original source for an accessible PDF, falls back to OpenAlex for missing abstracts and open-access PDF links, and can match an arXiv preprint by title and authors or look up an open copy through Semantic Scholar. The note records the PDF source and version. You can also drag and drop a local PDF directly into the import modal or attach it later via the command palette, which automatically backfills any missing abstract from the PDF text.

To find the main figure, Paper Bridge looks for captions in the paper's HTML that describe the architecture, framework, or system overview, and falls back to the official arXiv TeX source bundle when no HTML version is available (rendering standalone PDF figures to PNG). The note embeds the image and uses it as its cover. If the choice is ambiguous, run the main figure command on the open note and choose by caption. For papers available only as local PDFs, use the interactive PDF figure cropper command to detect captions, adjust the crop box, and export a PNG directly into `images/`. Supported image formats are PNG, JPEG, GIF, and WebP. The size limits are 20 MB per figure and 80 MB per PDF.

## Development

Use Node.js 18 or later. The build and offline tests use no third-party dependencies.

```sh
npm run build
npm run check
npm test
```

See the [desktop test notes](https://github.com/BIT-Penry/Paper-Bridge/blob/main/docs/manual-test-2026-11-11.md) and the [release checklist](https://github.com/BIT-Penry/Paper-Bridge/blob/main/docs/release-checklist.md).

The integrated plugin is distributed under [GNU AGPLv3](LICENSE). It includes a modified [Annotator 0.3.9](https://github.com/elias-sundqvist/obsidian-annotator) by Elias Sundqvist. See the [source and rebuild instructions](docs/reader-source.md), [original Paper Bridge MIT notice](licenses/PAPER-BRIDGE-MIT.txt) and [third-party notices](THIRD-PARTY-NOTICES.txt). Paper PDFs, figures, and abstracts belong to their respective rights holders. Provider icons are from [Lobe Icons](https://github.com/lobehub/lobe-icons) (MIT).
