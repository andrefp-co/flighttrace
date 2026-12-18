# Explore and review projects

Open [Explore](../hub.html#explore) in FlightTrace. You can filter **Examples** and **Open projects** by discipline or keyword locally. **Save copy** on the Teton example creates a separate local revision. Open **Projects** to inspect it before restoring it in Studio.

The curated directory links to independent projects. Each project has its own license, dependencies and engineering assumptions. Opening a repository takes you to GitHub. FlightTrace does not install or execute its code.

## Public search

**GitHub search** sends a request only when you submit a query. Use public keywords such as `KiCad sensor board`. Leave proprietary details, credentials and personal data out of search terms. The browser contacts GitHub directly and sends the query and normal connection metadata. The request omits credentials, the page referrer and project data.

[GitHub repository search](https://docs.github.com/en/rest/search/search#search-repositories) returns up to 20 unarchived public results sorted by stars. Popularity tells you nothing about validation. If GitHub is unavailable or rate-limited, the curated directory still works locally.

## Request a design review

1. Save your changes in Studio and open **Explore > Peer review**. Confirm the displayed project name.
2. Select **Download snapshot**. Inspect the SWORT-1 JSON before sending it through a channel approved for your project. It can contain geometry, firmware, telemetry and location data. Loose files and unsaved editor changes are excluded.
3. The reviewer selects the received file under **Compare a received copy**. Select only trusted projects up to 12 MB with a named workspace and a recorded run. A local baseline is optional. With one loaded, FlightTrace lists changed areas and shows selected numeric values available in both snapshots.
4. Write review notes and select **Download notes** before navigating away. The text report includes the comparison and your comments. Send it back separately.
5. To retain the received project, choose **Save as revision**. The active project remains unchanged. Review the saved copy in **Projects** before restoring it.

File selection and comparison stay on your device. There is no automatic publishing, merge or live synchronization in this workflow. The comparison checks saved fields, including recorded runs. It cannot establish file authenticity, design equivalence or hardware safety. Studio applies its regular project checks when you restore a revision.
