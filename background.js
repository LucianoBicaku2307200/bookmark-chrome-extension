// Background Service Worker

// Create the context menu when the extension is installed
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "save-to-bookmarks",
    title: "Save to Bookmarks",
    contexts: ["page", "link"]
  });
});

// Handle context menu clicks
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "save-to-bookmarks") {
    // Determine the URL and Title to save
    const url = info.linkUrl || info.pageUrl;
    const title = tab.title || "New Bookmark"; // If saving a link, we might not have the title yet, popup handles fetching

    // Save intention to storage so popup can pick it up if opened manually, 
    // OR pass it via query params to the window we are about to open.
    
    // Open the popup as a standalone window (since we can't open the extension popup programmatically)
    // We center it on the screen
    chrome.windows.create({
      url: `popup.html?url=${encodeURIComponent(url)}&title=${encodeURIComponent(title)}&from_context=true`,
      type: "popup",
      width: 400,
      height: 600
    });
  }
});
