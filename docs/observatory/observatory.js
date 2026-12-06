(function () {
  "use strict";

  var catalog = window.SHARINEKO_OBSERVATORY_CATALOG;
  var entry = document.querySelector("[data-entry]");
  var viewer = document.querySelector("[data-viewer]");
  var video = document.querySelector("[data-entry-video]");
  var openButton = document.querySelector("[data-open]");
  var tripButton = document.querySelector("[data-trip]");
  var tripNotice = document.querySelector("[data-trip-notice]");
  var returnButton = document.querySelector("[data-return]");
  var nextButton = document.querySelector("[data-next]");
  var destinationButtons = document.querySelector("[data-destinations]");
  var photo = document.querySelector("[data-photo]");
  var destinationName = document.querySelector("[data-destination-name]");
  var photoTitle = document.querySelector("[data-photo-title]");
  var photoNote = document.querySelector("[data-photo-note]");
  var photoCount = document.querySelector("[data-photo-count]");
  var photoDate = document.querySelector("[data-photo-date]");
  var photoPublicationDate = document.querySelector("[data-photo-publication-date]");
  var photoObservation = document.querySelector("[data-photo-observation]");
  var photoCredit = document.querySelector("[data-photo-credit]");
  var photoProcessing = document.querySelector("[data-photo-processing]");
  var photoRights = document.querySelector("[data-photo-rights]");
  var photoModification = document.querySelector("[data-photo-modification]");
  var photoSource = document.querySelector("[data-photo-source]");
  var photoTerms = document.querySelector("[data-photo-terms]");
  var usageLink = document.querySelector("[data-usage]");
  var selectedDestination = null;
  var imageIndex = 0;
  var freeSequence = [];
  var freeIndex = 0;
  var trip = null;
  var tripChoices = [];

  function findDestination(id) {
    return catalog.destinations.filter(function (destination) {
      return destination.id === id;
    })[0] || null;
  }

  function getImage() {
    if (selectedDestination) {
      return selectedDestination.images[imageIndex];
    }
    return freeSequence[freeIndex].image;
  }

  function updateSelectedButton() {
    var buttons = destinationButtons.querySelectorAll("button");
    Array.prototype.forEach.call(buttons, function (button) {
      var isSelected = selectedDestination && button.dataset.destination === selectedDestination.id;
      button.setAttribute("aria-pressed", isSelected ? "true" : "false");
    });
  }

  function render() {
    var image = trip ? trip.image : getImage();
    var destination = trip ? trip.destination : selectedDestination || freeSequence[freeIndex].destination;
    var current = selectedDestination ? imageIndex : freeIndex;
    var total = selectedDestination ? selectedDestination.images.length : freeSequence.length;
    photo.src = image.image;
    photo.alt = image.alt;
    destinationName.textContent = destination.name;
    photoTitle.textContent = image.title;
    photoNote.textContent = image.note;
    photoCount.textContent = trip ? "" : String(current + 1) + " / " + String(total);
    nextButton.hidden = Boolean(trip);
    tripNotice.hidden = !trip || !trip.fallback;
    photoCredit.textContent = image.credit;
    photoSource.href = image.source;
    photoSource.textContent = "NASA/JPL公式ページ（" + image.id + "）";
    if (image.captureDate) {
      photoDate.textContent = "撮影日：" + image.captureDate;
      photoDate.hidden = false;
    } else {
      photoDate.textContent = "";
      photoDate.hidden = true;
    }
    if (image.publicationDate) {
      photoPublicationDate.textContent = "公開・追加日：" + image.publicationDate;
      photoPublicationDate.hidden = false;
    } else {
      photoPublicationDate.textContent = "";
      photoPublicationDate.hidden = true;
    }
    if (image.observationNote) {
      photoObservation.textContent = "画像について：" + image.observationNote;
      photoObservation.hidden = false;
    } else {
      photoObservation.textContent = "";
      photoObservation.hidden = true;
    }
    if (image.processingNote) {
      photoProcessing.textContent = "画像処理：" + image.processingNote;
      photoProcessing.hidden = false;
    } else {
      photoProcessing.textContent = "";
      photoProcessing.hidden = true;
    }
    if (image.rightsNote) {
      photoRights.textContent = "権利表記：" + image.rightsNote;
      photoRights.hidden = false;
    } else {
      photoRights.textContent = "";
      photoRights.hidden = true;
    }
    photoModification.textContent = "変更：" + image.displayModification;
    photoTerms.href = image.termsUrl;
    photoTerms.textContent = image.terms;
    updateSelectedButton();
  }

  function resetViewer() {
    trip = null;
    selectedDestination = null;
    imageIndex = 0;
    freeIndex = 0;
    render();
  }

  function openViewer() {
    resetViewer();
    showViewer();
  }

  function showViewer() {
    entry.hidden = true;
    viewer.hidden = false;
    video.pause();
    viewer.focus();
  }

  function todayInJapan() {
    return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
  }

  async function loadDailyTrip() {
    var controller = new AbortController();
    var timeout = setTimeout(function () { controller.abort(); }, 2500);
    try {
      var date = todayInJapan();
      var response = await fetch("./daily-trip.json?date=" + date, {
        signal: controller.signal,
        cache: "no-cache"
      });
      if (!response.ok) return null;
      var data = await response.json();
      if (!data || data.date !== date || date !== todayInJapan() || !data.image) return null;
      var destination = findDestination(data.destination);
      var image = data.image;
      var required = ["id", "title", "note", "alt", "credit", "displayModification", "terms"];
      if (!destination || !required.every(function (field) {
        return typeof image[field] === "string" && image[field].trim();
      })) return null;
      if (!/^PIA[0-9]+$/.test(image.id) ||
          image.image !== "./daily-images/" + image.id + ".jpg" ||
          !/^https:\/\/science\.nasa\.gov\/photojournal\/[a-z0-9-]+\/$/.test(image.source) ||
          image.termsUrl !== "https://www.jpl.nasa.gov/jpl-image-use-policy/") return null;

      var preload = new Image();
      preload.src = image.image;
      await Promise.race([
        preload.decode(),
        new Promise(function (_, reject) {
          if (controller.signal.aborted) {
            reject(new Error("Daily image timed out"));
          } else {
            controller.signal.addEventListener("abort", function () {
              reject(new Error("Daily image timed out"));
            }, { once: true });
          }
        })
      ]);
      return date === todayInJapan() ? { destination: destination, image: image } : null;
    } catch (error) {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function openTrip() {
    tripButton.disabled = true;
    openButton.disabled = true;
    tripButton.textContent = "出発の準備中…";
    try {
      trip = await loadDailyTrip();
      if (!trip) {
        var choice = tripChoices[Math.floor(Math.random() * tripChoices.length)];
        trip = { destination: choice.destination, image: choice.image, fallback: true };
      }
      render();
      showViewer();
    } finally {
      tripButton.textContent = "おまかせ宇宙旅行";
      tripButton.disabled = false;
      openButton.disabled = false;
    }
  }

  function returnToEntry() {
    var focusTarget = trip ? tripButton : openButton;
    trip = null;
    entry.hidden = false;
    viewer.hidden = true;
    selectedDestination = null;
    imageIndex = 0;
    freeIndex = 0;
    video.currentTime = 0;
    var playPromise = video.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch(function () { return; });
    }
    focusTarget.focus();
  }

  function nextImage() {
    if (selectedDestination) {
      imageIndex = (imageIndex + 1) % selectedDestination.images.length;
    } else {
      freeIndex = (freeIndex + 1) % freeSequence.length;
    }
    render();
  }

  function selectDestination(event) {
    var button = event.target.closest("button[data-destination]");
    if (!button) {
      return;
    }
    trip = null;
    selectedDestination = findDestination(button.dataset.destination);
    imageIndex = 0;
    render();
    photo.focus();
  }

  function buildDestinations() {
    catalog.destinations.forEach(function (destination) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "destination-button";
      button.dataset.destination = destination.id;
      button.setAttribute("aria-pressed", "false");
      button.textContent = destination.name;
      destinationButtons.appendChild(button);
    });
  }

  function initialize() {
    if (!catalog || catalog.destinations.length !== 5) {
      throw new Error("The observatory catalog is invalid.");
    }
    var earth = findDestination("earth");
    var saturn = findDestination("saturn");
    if (!earth || !saturn || earth.images[0].id !== "as08-14-2383" || saturn.images[0].id !== "PIA17172") {
      throw new Error("The opening sequence is invalid.");
    }
    freeSequence = [
      { destination: earth, image: earth.images[0] },
      { destination: saturn, image: saturn.images[0] }
    ];
    catalog.destinations.forEach(function (destination) {
      destination.images.forEach(function (image) {
        tripChoices.push({ destination: destination, image: image });
      });
    });
    buildDestinations();
    usageLink.href = catalog.usageUrl;
    openButton.addEventListener("click", openViewer);
    tripButton.addEventListener("click", openTrip);
    returnButton.addEventListener("click", returnToEntry);
    nextButton.addEventListener("click", nextImage);
    destinationButtons.addEventListener("click", selectDestination);
    resetViewer();
  }

  try {
    initialize();
  } catch (error) {
    tripButton.disabled = true;
    openButton.disabled = true;
    openButton.textContent = "展望台を準備できませんでした";
  }
}());
