const uglifycss = require('uglifycss');
const escape = require('html-entities').AllHtmlEntities;
const fs = require('fs');
const path = require('path');
const _ = require('lodash');

const getConfig = () => {
    let config = JSON.parse(fs.readFileSync(path.join(__dirname, '../config', 'settings.json'), 'utf8'));
    const localConfigFilePath = path.join(__dirname, '../config', 'settings-local.json');

    // Check for local config file and merge with base settings
    if(fs.existsSync(localConfigFilePath)){
        const localConfigFile = JSON.parse(fs.readFileSync(localConfigFilePath, 'utf8'));
        config = Object.assign(config, localConfigFile);
    }

    // Override from env.yaml environment file
    Object.keys(config).forEach((configKey) => {
        if(process.env[configKey]){
            config[configKey] = process.env[configKey];
        }
    });

    config.customCss = typeof config.customCss !== 'undefined' ? escape.decode(config.customCss) : null;
    config.footerHtml = typeof config.footerHtml !== 'undefined' ? escape.decode(config.footerHtml) : null;
    config.googleAnalytics = typeof config.googleAnalytics !== 'undefined' ? escape.decode(config.googleAnalytics) : null;

    // setup theme
    config.themeViews = '';
    if(typeof config.theme === 'undefined' || config.theme === ''){
        config.theme = 'Cloth'; // Default to Cloth theme
    }

    config.themeViews = `../views/themes/${config.theme}/`;

    // set the environment for files
    config.env = '.min';
    if(process.env.NODE_ENV === 'development' || process.env.NODE_ENV === undefined){
        config.env = '';
    }

    // load modules
    try{
        config.modules.loaded = {};
        const modulesDir = path.join(__dirname, 'modules');
        Object.keys(config.modules.enabled).forEach((mod) => {
            const moduleName = config.modules.enabled[mod];
            // Module names must be strings resolving to a file inside ./modules.
            // Anything else (traversal, absolute paths, non-strings) is skipped.
            if(typeof moduleName !== 'string'){
                console.log(`Skipping module '${mod}': invalid module name`);
                return;
            }
            const modulePath = path.resolve(modulesDir, moduleName);
            if(modulePath.startsWith(modulesDir + path.sep) !== true){
                console.log(`Skipping module '${mod}': '${moduleName}' resolves outside the modules directory`);
                return;
            }
            config.modules.loaded[mod] = require(modulePath);
        });
    }catch(ex){
        console.log('Could not load modules, check your config.', ex);
        process.exit(1);
    }

    return config;
};

const getPaymentConfig = (gateway) => {
    const siteConfig = getConfig();

    // Read the Gateway config
    const config = {};
    _.forEach(siteConfig.paymentGateway, (gateway) => {
        const gateConfigFile = path.join(__dirname, '../config', 'payment', 'config', `${gateway}.json`);
        if(fs.existsSync(gateConfigFile)){
            config[gateway] = JSON.parse(fs.readFileSync(gateConfigFile, 'utf8'));
        }

        // Override from env.yaml environment file
        Object.keys(config[gateway]).forEach((configKey) => {
            if(process.env[gateway] && process.env[gateway][configKey]){
                config[gateway][configKey] = process.env[gateway][configKey];
            }
        });
    });

    // If Gateway supplied, return that Gateway config
    if(gateway && config[gateway]){
        return config[gateway];
    }

    return config;
};

// The settings fields which are allowed to be updated. Any submitted field
// outside of this list is silently dropped to prevent mass assignment of
// sensitive settings (CWE-915).
const allowedConfigFields = [
    'cartTitle',
    'cartDescription',
    'cartLogo',
    'baseUrl',
    'emailAddress',
    'currencySymbol',
    'currencyISO',
    'theme',
    'productsPerRow',
    'productsPerPage',
    'productOrderBy',
    'productOrder',
    'footerHtml',
    'footerHtml_input',
    'googleAnalytics',
    'googleAnalytics_input',
    'customCss',
    'customCss_input',
    'emailHost',
    'emailPort',
    'emailSecure',
    'emailUser',
    'emailPassword'
];

const updateConfig = (fields) => {
    const settingsFile = getConfig();

    // Filter the supplied fields to the known settings fields
    const safeFields = {};
    _.forEach(fields, (value, key) => {
        if(allowedConfigFields.includes(key)){
            safeFields[key] = value;
        }
    });

    // A theme must match an installed theme directory to prevent path traversal
    if(safeFields.theme){
        const themes = fs.readdirSync(path.join(__dirname, '../views', 'themes'))
            .filter((file) => fs.statSync(path.join(__dirname, '../views', 'themes', file)).isDirectory());
        if(!themes.includes(safeFields.theme)){
            delete safeFields.theme;
        }
    }

    _.forEach(safeFields, (value, key) => {
        settingsFile[key] = value;
        if(key === 'customCss_input'){
            settingsFile.customCss = escape.encode(uglifycss.processString(value));
        }
        if(key === 'footerHtml_input'){
            const footerHtml = typeof value !== 'undefined' || value === '' ? escape.encode(value) : '';
            settingsFile.footerHtml = footerHtml;
        }
        if(key === 'googleAnalytics_input'){
            const googleAnalytics = typeof value !== 'undefined' ? escape.encode(value) : '';
            settingsFile.googleAnalytics = googleAnalytics;
        }
    });

    // delete any settings
    delete settingsFile.customCss_input;
    delete settingsFile.footerHtml_input;
    delete settingsFile.googleAnalytics_input;

    if(safeFields.emailSecure === 'on'){
        settingsFile.emailSecure = true;
    }else{
        settingsFile.emailSecure = false;
    }

    if(safeFields.emailPort){
        settingsFile.emailPort = parseInt(safeFields.emailPort);
    }

    if(safeFields.productsPerRow){
        settingsFile.productsPerRow = parseInt(safeFields.productsPerRow);
    }

    if(safeFields.productsPerPage){
        settingsFile.productsPerPage = parseInt(safeFields.productsPerPage);
    }

    // If we have a local settings file (not git tracked) we loop its settings and save
    // and changes made to them. All other settings get updated to the base settings file.
    const localSettingsFile = path.join(__dirname, '../config', 'settings-local.json');
    if(fs.existsSync(localSettingsFile)){
        const localSettings = JSON.parse(fs.readFileSync(localSettingsFile));
        _.forEach(localSettings, (value, key) => {
            if(safeFields[key]){
                localSettings[key] = safeFields[key];

                // Exists in local so remove from main settings file
                delete settingsFile[key];
            }
        });
        // Save our local settings
        try{
            fs.writeFileSync(localSettingsFile, JSON.stringify(localSettings, null, 4));
        }catch(exception){
            console.log('Failed to save local settings file', exception);
        }
    }

    // write base settings file
    const baseSettingsFile = path.join(__dirname, '../config', 'settings.json');
    try{
        fs.writeFileSync(baseSettingsFile, JSON.stringify(settingsFile, null, 4));
        return true;
    }catch(exception){
        return false;
    }
};

const updateConfigLocal = (field) => {
    const localSettingsFile = path.join(__dirname, '../config', 'settings-local.json');
    try{
        let localSettings = {};
        if(fs.existsSync(localSettingsFile)){
            localSettings = JSON.parse(fs.readFileSync(localSettingsFile));
        }
        Object.assign(localSettings, field);
        fs.writeFileSync(localSettingsFile, JSON.stringify(localSettings, null, 4));
    }catch(exception){
        console.log('Failed to save local settings file', exception);
    }
};

module.exports = {
    getConfig,
    getPaymentConfig,
    updateConfig,
    updateConfigLocal
};
