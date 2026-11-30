const USER_DATA_KEY = "farmwise_user";

export function getUserData() {
  const data = localStorage.getItem(USER_DATA_KEY);

  if (!data) {
    return null;
  }

  try {
    const parsed = JSON.parse(data);

    // Migrate old data structure to new one
    return migrateUserData(parsed);
  } catch {
    return null;
  }
}

export function saveUserData(data) {
  localStorage.setItem(
    USER_DATA_KEY,
    JSON.stringify(data)
  );
}

export function updateUserData(updates) {
  const currentData = getUserData() || {};

  const updatedData = {
    ...currentData,
    ...updates,
  };

  saveUserData(updatedData);

  return updatedData;
}

// Migration function to handle old data structure
function migrateUserData(oldData) {
  // If already in new format, return as is
  if (oldData.cropPreferences !== undefined &&
      oldData.fields !== undefined &&
      oldData.crops !== undefined &&
      oldData.currentCropId !== undefined &&
      oldData.farmerId !== undefined) {
    return oldData;
  }

  // Migrate from old format
  const migrated = {
    ...oldData,
    // Rename crops to cropPreferences (if it's an array of strings)
    cropPreferences: Array.isArray(oldData.crops) &&
                    oldData.crops.length > 0 &&
                    typeof oldData.crops[0] === 'string'
                    ? oldData.crops
                    : [],
    // Initialize new arrays
    fields: oldData.fields || [],
    crops: [],
    currentCropId: null,
    onboardingCompleted: oldData.onboardingCompleted || false,
    farmerId: oldData.farmerId || null
  };

  // Migrate existing currentCrop to crops array if it exists
  if (oldData.currentCrop && oldData.currentCrop.crop) {
    const migratedCrop = {
      id: Date.now(), // Generate a unique ID
      crop: oldData.currentCrop.crop,
      fieldId: null, // Will be set later when user assigns to a field
      area: oldData.currentCrop.area || 0,
      sowingDate: oldData.currentCrop.sowingDate || "",
      status: "active"
    };

    migrated.crops.push(migratedCrop);
    // If there's only one migrated crop, set it as current
    if (migrated.crops.length === 1) {
      migrated.currentCropId = migratedCrop.id;
    }
  }

  // Remove old properties
  delete migrated.currentCrop; // Remove old currentCrop object

  return migrated;
}

export function clearUserData() {
  localStorage.removeItem(USER_DATA_KEY);
}

/**
 * Clear authentication-related and user-specific cached data on logout.
 * Removes the JWT token and the farmwise_user store (farmerId, profile,
 * fields, crops, cropPreferences, currentCropId, onboardingCompleted,
 * completedTasks, email). Does not touch unrelated application preferences.
 */
export function logout() {
  try {
    localStorage.removeItem("farmwise_token");
  } catch {
    // Storage may be unavailable.
  }
  try {
    clearUserData();
  } catch {
    // Storage may be unavailable.
  }
}

// Field helpers (keep existing for compatibility)
export function getFields() {
  const userData = getUserData();
  return userData?.fields || [];
}

export function saveFields(fields) {
  return updateUserData({
    fields,
  });
}

// New crop helpers
export function getCrops() {
  const userData = getUserData();
  return userData?.crops || [];
}

export function saveCrops(crops) {
  return updateUserData({
    crops,
  });
}

export function updateCrops(crops) {
  return updateUserData({
    crops,
  });
}

// New cropPreference helpers
export function getCropPreferences() {
  const userData = getUserData();
  return userData?.cropPreferences || [];
}

export function saveCropPreferences(cropPreferences) {
  return updateUserData({
    cropPreferences,
  });
}

// Current crop helper - returns the currently selected crop
export function getCurrentCrop() {
  const userData = getUserData();
  if (!userData) return null;

  if (userData.currentCropId === null) return null;

  return userData.crops.find(crop => crop.id === userData.currentCropId) || null;
}

export function setCurrentCrop(cropId) {
  return updateUserData({
    currentCropId: cropId,
  });
}

// Area calculation helpers
export function getUsedAreaForField(fieldId) {
  const crops = getCrops();
  return crops.reduce((total, crop) => {
    if (Number(crop.fieldId) === fieldId) {
      return total + (crop.area || 0);
    }
    return total;
  }, 0);
}

export function getRemainingAreaForField(fieldId) {
  const fields = getFields();
  const field = fields.find(f => f.id === fieldId);

  if (!field) return 0;

  const usedArea = getUsedAreaForField(fieldId);
  return Math.max(0, (field.area || 0) - usedArea);
}

export function getTotalFieldArea() {
  const fields = getFields();
  return fields.reduce((total, field) => total + (field.area || 0), 0);
}

// ========== Async API Helper Functions (separate from sync helpers) ==========
import { createFarmer, getFarmerById, updateFarmer } from '../services/api';

// Create farmer profile from user data (requires email, name, state, district, location)
// Returns the created farmer data on success
export async function createFarmerProfile(farmerData) {
  try {
    const response = await createFarmer(farmerData);
    // Backend returns { success: true, message, data: farmer }
    if (response.success && response.data) {
      // Store the farmerId and profile in userData
      await updateUserData({
        farmerId: response.data._id,
        profile: {
          name: response.data.name,
          email: response.data.email,
          state: response.data.state,
          district: response.data.district,
          village: response.data.village,
          crops: response.data.crops,
          landArea: response.data.landArea,
          numberOfFields: response.data.numberOfFields,
          currentCrop: response.data.currentCrop,
          profileCompleted: response.data.profileCompleted,
        },
      });
      return response.data;
    } else {
      throw new Error(response.message || 'Failed to create farmer profile');
    }
  } catch (error) {
    console.error('Error creating farmer profile:', error);
    throw error;
  }
}

// Fetch farmer profile by ID
export async function fetchFarmerProfile(farmerId) {
  try {
    const response = await getFarmerById(farmerId);
    if (response.success && response.data) {
      return response.data;
    } else {
      throw new Error(response.message || 'Failed to fetch farmer profile');
    }
  } catch (error) {
    console.error('Error fetching farmer profile:', error);
    throw error;
  }
}

// Update farmer profile
export async function updateFarmerProfile(farmerId, farmerData) {
  try {
    const response = await updateFarmer(farmerId, farmerData);
    if (response.success && response.data) {
      return response.data;
    } else {
      throw new Error(response.message || 'Failed to update farmer profile');
    }
  } catch (error) {
    console.error('Error updating farmer profile:', error);
    throw error;
  }
}

// Optional: sync farmer profile from backend to localStorage (read-only, does not overwrite localStorage unless explicitly called)
// This function fetches and returns the data; caller decides whether to merge.
export async function syncFarmerProfileFromBackend(farmerId) {
  try {
    const farmerData = await fetchFarmerProfile(farmerId);
    return farmerData;
  } catch (error) {
    console.error('Error syncing farmer profile from backend:', error);
    throw error;
  }
}