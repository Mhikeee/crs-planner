# CRS Planner Assistant for Chrome

This unpacked extension uses the same JavaScript on Windows and macOS. It has
no native executable and does not use Python or Playwright. It is an unofficial
tool and is not yet distributed by the Chrome Web Store.

## One-time setup

1. Download and extract the extension ZIP from the GitHub release.
2. Go to `chrome://extensions` in desktop Chrome. Turn on **Developer mode**
   and choose **Load unpacked**. Select the extracted folder containing
   `manifest.json`. Keep that folder in place.
3. Open or reload the GitHub planner. No browser-wide permissions or native
   helper are needed. School-managed computers may disable unpacked extensions.

## Add a ranked wishlist

1. Build schedules on the GitHub planner and select **Open CRS Assistant**.
2. In the official CRS tab that opens, sign in directly and open
   **Preenlistment** for the wishlist term.
3. Compare the displayed term and ranked codes, click **Auto-add ranked
   wishes**, and confirm. The extension clicks only the visible CRS Search,
   Show classes, and Add controls needed for a matching code and section.
4. Review **My Desired Classes** in CRS. Adjust rankings if needed and click
   **Save Rankings** yourself. Adding a wish does not grant enrollment.

The staging button on GitHub alone does not modify a CRS account. The
extension keeps the term and ranked codes in Chrome's session storage, and
does not read or send passwords or cookies. It stops on an unexpected prompt
or missing confirmation and does not retry an uncertain Add. Close the CRS
assistant tab to discard its staged list. The extension's toolbar popup can
switch back to that tab.
