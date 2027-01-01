import { AdminSettings } from '../models/AdminSettings.js';
import { cleanNonStaticSettings, SETTING_SECTIONS } from '../utils/defaultSettings.js';
import { validateBranchSelection, userAllowedBranches, canUserWriteBranch } from '../utils/branchHelper.js';
import { getCached, invalidateCachePrefix } from '../utils/responseCache.js';

const MASTER_IDENTIFIER = 'master_admin_settings';

/**
 * Helper to get or initialize master settings
 */
export const getOrInitSettings = async () => {
  let settings = await AdminSettings.findOne({ identifier: MASTER_IDENTIFIER });
  if (!settings) {
    settings = await AdminSettings.create({
      identifier: MASTER_IDENTIFIER,
      ...cleanNonStaticSettings,
    });
  }
  return settings;
};

/**
 * @route   GET /api/settings
 * @desc    Get all admin settings (returns clean non-static object if freshly initialized)
 */
export const getSettings = async (req, res, next) => {
  try {
    const settings = await getCached('settings:master', 15000, async () => {
      const doc = await getOrInitSettings();
      return doc && typeof doc.toObject === 'function' ? doc.toObject() : doc;
    });
    return res.status(200).json({
      success: true,
      message: 'Admin settings retrieved successfully',
      data: settings,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @route   PUT /api/settings
 * @desc    Update all or multiple sections of admin settings
 */
export const updateSettings = async (req, res, next) => {
  try {
    let settings = await getOrInitSettings();

    const incomingData = req.body || {};

    // Validate preferences.activeBranch when provided
    if (incomingData.preferences && incomingData.preferences.activeBranch !== undefined) {
      const restricted = userAllowedBranches(req.user);
      const check = await validateBranchSelection(incomingData.preferences.activeBranch, { allowAll: !restricted, fallbackAll: !restricted });
      if (!check.ok) {
        return res.status(400).json({ success: false, message: check.message });
      }
      if (restricted && !canUserWriteBranch(req.user, check.branch)) {
        return res.status(403).json({
          success: false,
          code: 'BRANCH_ACCESS_DENIED',
          message: `Access restricted: cannot switch active branch to '${check.branch}'.`
        });
      }
      incomingData.preferences = { ...incomingData.preferences, activeBranch: check.branch };
    }

    // Update each provided section
    for (const section of SETTING_SECTIONS) {
      if (incomingData[section] !== undefined) {
        settings[section] = {
          ...(settings[section] ? settings[section].toObject() : {}),
          ...incomingData[section],
        };
        settings.markModified(section);
      }
    }

    // Keep preferences.country synced when Platform Identity country is set
    if (incomingData.general && incomingData.general.country) {
      const nextCountry = String(incomingData.general.country).trim().toUpperCase();
      if (nextCountry) {
        settings.preferences = {
          ...(settings.preferences ? settings.preferences.toObject() : {}),
          country: nextCountry,
        };
        settings.markModified('preferences');
      }
    }

    await settings.save();
    invalidateCachePrefix('settings:');

    return res.status(200).json({
      success: true,
      message: 'Admin settings updated successfully',
      data: settings,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @route   GET /api/settings/:section
 * @desc    Get a specific settings section (e.g. invoiceSender, theme, smtp)
 */
export const getSection = async (req, res, next) => {
  try {
    const { section } = req.params;

    if (!SETTING_SECTIONS.includes(section)) {
      return res.status(400).json({
        success: false,
        message: `Invalid section '${section}'. Allowed sections: ${SETTING_SECTIONS.join(', ')}`,
      });
    }

    const settings = await getCached('settings:master', 15000, async () => {
      const doc = await getOrInitSettings();
      return doc && typeof doc.toObject === 'function' ? doc.toObject() : doc;
    });
    return res.status(200).json({
      success: true,
      section,
      data: settings[section],
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @route   PUT /api/settings/:section
 * @route   PATCH /api/settings/:section
 * @desc    Update a single settings section
 */
export const updateSection = async (req, res, next) => {
  try {
    const { section } = req.params;

    if (!SETTING_SECTIONS.includes(section)) {
      return res.status(400).json({
        success: false,
        message: `Invalid section '${section}'. Allowed sections: ${SETTING_SECTIONS.join(', ')}`,
      });
    }

    const settings = await getOrInitSettings();
    const sectionUpdates = { ...(req.body || {}) };

    if (section === 'preferences' && sectionUpdates.activeBranch !== undefined) {
      const restricted = userAllowedBranches(req.user);
      const check = await validateBranchSelection(sectionUpdates.activeBranch, { allowAll: !restricted, fallbackAll: !restricted });
      if (!check.ok) {
        return res.status(400).json({ success: false, message: check.message });
      }
      if (restricted && !canUserWriteBranch(req.user, check.branch)) {
        return res.status(403).json({
          success: false,
          code: 'BRANCH_ACCESS_DENIED',
          message: `Access restricted: cannot switch active branch to '${check.branch}'.`
        });
      }
      sectionUpdates.activeBranch = check.branch;
    }

    // Merge or replace updates in section
    settings[section] = {
      ...(settings[section] ? settings[section].toObject() : {}),
      ...sectionUpdates,
    };
    settings.markModified(section);

    if (section === 'general' && sectionUpdates.country) {
      const nextCountry = String(sectionUpdates.country).trim().toUpperCase();
      if (nextCountry) {
        settings.preferences = {
          ...(settings.preferences ? settings.preferences.toObject() : {}),
          country: nextCountry,
        };
        settings.markModified('preferences');
      }
    }

    await settings.save();
    invalidateCachePrefix('settings:');

    return res.status(200).json({
      success: true,
      message: `Settings section '${section}' updated successfully`,
      section,
      data: settings[section],
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @route   POST /api/settings/reset
 * @desc    Reset all settings to the clean non-static representation (Section 17)
 */
export const resetSettings = async (req, res, next) => {
  try {
    let settings = await AdminSettings.findOne({ identifier: MASTER_IDENTIFIER });

    if (settings) {
      for (const section of SETTING_SECTIONS) {
        settings[section] = { ...cleanNonStaticSettings[section] };
      }
      await settings.save();
    } else {
      settings = await AdminSettings.create({
        identifier: MASTER_IDENTIFIER,
        ...cleanNonStaticSettings,
      });
    }
    invalidateCachePrefix('settings:');

    return res.status(200).json({
      success: true,
      message: 'All admin settings reset to clean non-static defaults successfully',
      data: settings,
    });
  } catch (error) {
    next(error);
  }
};

