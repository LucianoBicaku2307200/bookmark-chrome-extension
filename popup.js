import { config } from "./config.js";

// State
let state = {
  title: "",
  url: "",
  description: "",
  favicon: "",
  collectionId: "", 
  tags: [], // array of string IDs
  isFavorite: false,
  hasDarkIcon: false,
  isYoutubeVideo: false,
  duration: "",
  thumbnail: "",
  accessToken: "", // Will be set after login
  userId: ""
};

// DOM Elements
const form = document.getElementById("bookmark-form");
const titleInput = document.getElementById("title");
const urlInput = document.getElementById("url");
const descInput = document.getElementById("description");
const faviconInput = document.getElementById("favicon");
const collectionSelect = document.getElementById("collection");
const tagsContainer = document.getElementById("tags-container");
const isYoutubeCheckbox = document.getElementById("is-youtube");
const isFavoriteCheckbox = document.getElementById("is-favorite");
const hasDarkIconCheckbox = document.getElementById("has-dark-icon");
const loadingOverlay = document.getElementById("loading-overlay");
const loadingIndicator = document.getElementById("loading-indicator");
const statusMessage = document.getElementById("status-message");

// Initialization
document.addEventListener("DOMContentLoaded", async () => {
  if (!config.SUPABASE_URL || !config.SUPABASE_ANON_KEY) {
    showError("Missing Supabase Configuration in config.js");
    return;
  }

  // Attempt Login
  try {
    loadingOverlay.classList.remove("hidden");
    const authData = await login();
    state.accessToken = authData.access_token;
    state.userId = authData.user.id;
    loadingOverlay.classList.add("hidden");
  } catch (err) {
    console.error("Login failed:", err);
    loadingOverlay.classList.add("hidden");
    showError("Login Failed: " + err.message);
    return;
  }

  // Load initial data
  try {
    const tabData = await getCurrentTabInfo();
    populateForm(tabData);
    
    // Determine if YouTube
    if (isYoutubeUrl(tabData.url)) {
      isYoutubeCheckbox.checked = true;
      handleYoutubeToggle(true);
      fetchYoutubeData(tabData.url);
    }

    // Load Collections and Tags
    await Promise.all([
      fetchCollections(),
      fetchTags()
    ]);

  } catch (error) {
    console.error("Initialization error:", error);
    showError("Failed to initialize: " + error.message);
  }
});

// Event Listeners
form.addEventListener("submit", handleSubmit);
isYoutubeCheckbox.addEventListener("change", (e) => handleYoutubeToggle(e.target.checked));
document.getElementById("cancel-btn").addEventListener("click", () => window.close());
urlInput.addEventListener("blur", () => {
  if (isYoutubeCheckbox.checked && urlInput.value) {
    fetchYoutubeData(urlInput.value);
  }
});

// Helper Functions

async function login() {
  if (!config.USER_EMAIL || !config.USER_PASSWORD) {
    throw new Error("Missing EMAIL or PASSWORD in config.js");
  }

  const response = await fetch(`${config.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      "apikey": config.SUPABASE_ANON_KEY,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      email: config.USER_EMAIL,
      password: config.USER_PASSWORD
    })
  });

  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error_description || "Authentication failed");
  }

  return await response.json();
}

async function getCurrentTabInfo() {
  // Check if opened via context menu (query params)
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.has("url")) {
    return {
      url: urlParams.get("url"),
      title: urlParams.get("title") || "New Bookmark"
    };
  }

  // Otherwise get active tab
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tabs && tabs.length > 0) {
    return {
      url: tabs[0].url,
      title: tabs[0].title
    };
  }
  return { url: "", title: "" };
}

function populateForm(data) {
  state.url = data.url;
  state.title = data.title;
  
  urlInput.value = data.url;
  titleInput.value = data.title;
}

function isYoutubeUrl(url) {
  return url.includes("youtube.com") || url.includes("youtu.be");
}

function handleYoutubeToggle(isChecked) {
  state.isYoutubeVideo = isChecked;
  const durationGroup = document.getElementById("duration-group");
  const faviconGroup = document.getElementById("favicon-group");
  const darkIconGroup = document.getElementById("dark-icon-group");
  
  if (isChecked) {
    durationGroup.classList.remove("hidden");
    faviconGroup.classList.add("hidden");
    darkIconGroup.classList.add("hidden");
    
    // Auto-select YouTube collection if it exists
    selectCollectionByName("Youtube");
  } else {
    durationGroup.classList.add("hidden");
    faviconGroup.classList.remove("hidden");
    darkIconGroup.classList.remove("hidden");
  }
}

function selectCollectionByName(name) {
  const options = Array.from(collectionSelect.options);
  const match = options.find(opt => opt.text.toLowerCase() === name.toLowerCase());
  if (match) {
    collectionSelect.value = match.value;
  }
}

// API Interactions with Supabase

async function fetchCollections() {
  try {
    const response = await supabaseFetch("/rest/v1/collections?select=*&order=name.asc");
    if (!response.ok) throw new Error("Failed to fetch collections");
    
    const collections = await response.json();
    collectionSelect.innerHTML = "";
    
    collections.forEach(col => {
      const option = document.createElement("option");
      option.value = col.id;
      option.textContent = col.name;
      collectionSelect.appendChild(option);
    });
    
    // Try to set default to 'dev' or first
    const devCol = collections.find(c => c.name.toLowerCase() === "dev");
    if (devCol) collectionSelect.value = devCol.id;
    else if (collections.length > 0) collectionSelect.value = collections[0].id;
    
  } catch (error) {
    console.error("Collections error:", error);
    collectionSelect.innerHTML = "<option>Error loading collections</option>";
  }
}

async function fetchTags() {
  try {
    const response = await supabaseFetch("/rest/v1/tags?select=*&order=name.asc");
    if (!response.ok) throw new Error("Failed to fetch tags");
    
    const tags = await response.json();
    tagsContainer.innerHTML = "";
    
    tags.forEach(tag => {
      const chip = document.createElement("div");
      chip.className = "tag-chip";
      chip.textContent = tag.name;
      chip.dataset.id = tag.id;
      chip.dataset.color = tag.color; // e.g., "bg-red-100 text-red-800"
      
      chip.onclick = () => toggleTag(chip, tag);
      tagsContainer.appendChild(chip);
    });
    
  } catch (error) {
    console.error("Tags error:", error);
    tagsContainer.textContent = "Error loading tags";
  }
}

function toggleTag(chip, tag) {
  const id = tag.id;
  const index = state.tags.indexOf(id);
  
  if (index === -1) {
    state.tags.push(id);
    chip.classList.add("selected");
    // Apply styling for selected state (simple border/darker bg)
    chip.style.backgroundColor = "#e4e4e7"; 
    chip.style.borderColor = "#a1a1aa";
  } else {
    state.tags.splice(index, 1);
    chip.classList.remove("selected");
    chip.style.backgroundColor = "";
    chip.style.borderColor = "transparent";
  }
}

async function fetchYoutubeData(url) {
  if (!config.YOUTUBE_API_KEY) return;
  
  loadingIndicator.classList.remove("hidden");
  try {
    // Extract ID
    const match = url.match(/(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/);
    const videoId = match ? match[1] : null;
    
    if (!videoId) return;
    
    const apiUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails&id=${videoId}&key=${config.YOUTUBE_API_KEY}`;
    const response = await fetch(apiUrl);
    const data = await response.json();
    
    if (data.items && data.items.length > 0) {
      const item = data.items[0];
      const snippet = item.snippet;
      const contentDetails = item.contentDetails;
      
      titleInput.value = snippet.title;
      document.getElementById("duration").value = parseDuration(contentDetails.duration);
      
      const thumb = snippet.thumbnails.high?.url || snippet.thumbnails.medium?.url;
      state.thumbnail = thumb;
      
      // Update description only if empty or default
      if (!descInput.value) {
        descInput.value = snippet.description.substring(0, 200) + "...";
      }
      
      state.isYoutubeVideo = true;
      selectCollectionByName("Youtube");
    }
  } catch (err) {
    console.error("YouTube Fetch Error", err);
  } finally {
    loadingIndicator.classList.add("hidden");
  }
}

function parseDuration(pt) {
  return pt.replace("PT", "").replace("H", ":").replace("M", ":").replace("S", "");
}

async function handleSubmit(e) {
  e.preventDefault();
  
  loadingOverlay.classList.remove("hidden");
  
  // Gather Data
  const bookmarkData = {
    title: titleInput.value,
    url: urlInput.value,
    description: descInput.value,
    collection_id: collectionSelect.value,
    is_favorite: isFavoriteCheckbox.checked,
    has_dark_icon: hasDarkIconCheckbox.checked,
    user_id: state.userId // From auto-login
  };
  
  // Handle optional fields
  if (state.isYoutubeVideo) {
    bookmarkData.duration = document.getElementById("duration").value;
    bookmarkData.thumbnail = state.thumbnail;
  } else {
    // Auto favicon
    const favVal = faviconInput.value;
    if (favVal) {
      bookmarkData.favicon = favVal;
    } else {
      try {
        bookmarkData.favicon = `https://www.google.com/s2/favicons?domain=${new URL(bookmarkData.url).hostname}&sz=64`;
      } catch (e) {}
    }
  }

  try {
    // 1. Insert Bookmark
    const response = await supabaseFetch("/rest/v1/bookmarks", {
      method: "POST",
      body: JSON.stringify(bookmarkData),
      headers: {
        "Content-Type": "application/json",
        "Prefer": "return=representation" // To get the ID back
      }
    });
    
    if (!response.ok) {
        const errText = await response.text();
        throw new Error("Save failed: " + errText);
    }
    
    const result = await response.json();
    const newBookmark = result[0];
    
    // 2. Insert Tags
    if (state.tags.length > 0 && newBookmark) {
        const tagInserts = state.tags.map(tagId => ({
            bookmark_id: newBookmark.id,
            tag_id: tagId
        }));
        
        const tagResponse = await supabaseFetch("/rest/v1/bookmark_tags", {
            method: "POST",
            body: JSON.stringify(tagInserts),
            headers: { "Content-Type": "application/json" }
        });
        
        if (!tagResponse.ok) console.warn("Tags failed to save");
    }
    
    // Success
    loadingOverlay.classList.add("hidden");
    statusMessage.textContent = "Saved successfully!";
    statusMessage.className = "success-msg";
    statusMessage.classList.remove("hidden");
    
    setTimeout(() => {
        window.close();
    }, 1500);

  } catch (error) {
    loadingOverlay.classList.add("hidden");
    showError(error.message);
  }
}

async function supabaseFetch(endpoint, options = {}) {
  const headers = {
    "apikey": config.SUPABASE_ANON_KEY,
    "Authorization": `Bearer ${state.accessToken || config.SUPABASE_ANON_KEY}`,
    ...options.headers
  };
  
  return fetch(`${config.SUPABASE_URL}${endpoint}`, {
    ...options,
    headers
  });
}

function showError(msg) {
  statusMessage.textContent = msg;
  statusMessage.className = "error-msg";
  statusMessage.classList.remove("hidden");
}
