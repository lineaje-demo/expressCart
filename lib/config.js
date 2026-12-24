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
    // Only allow themes installed in the themes directory. A stored config
    // value is user controlled and must never be used to traverse the
    // filesystem when resolving the views path.
    const availableThemes = fs.readdirSync(path.join(__dirname, '../views', 'themes'))
        .filter((file) => fs.statSync(path.join(__dirname, '../views', 'themes', file)).isDirectory());
    if(typeof config.theme !== 'string' || config.theme === '' || availableThemes.includes(config.theme) === false){
        config.theme = 'Cloth'; // Default to Cloth theme
    }

    config.themeViews = `../views/themes/${config.theme}/`;

    // set the environment for files
    config.env = '.min';
    if(process.env.NODE_ENV === 'development' || process.env.NODE_ENV === undefined){
        config.env = '';
    }

    // Only allow payment gateways installed in the payment config directory.
    // A stored config value is user controlled and must never be used to
    // read or require files outside of the payment directories.
    const availableGateways = fs.readdirSync(path.join(__dirname, '../config', 'payment', 'config'))
        .filter((file) => file.endsWith('.json'))
        .map((file) => file.slice(0, -5));
    if(Array.isArray(config.paymentGateway)){
        config.paymentGateway = config.paymentGateway.filter((gateway) => availableGateways.includes(gateway));
    }else{
        config.paymentGateway = [];
    }

    // load modules
    try{
        config.modules.loaded = {};
        // Only allow modules installed in the modules directory. A stored
        // config value is user controlled and must never be used to require
        // arbitrary files.
        const availableModules = fs.readdirSync(path.join(__dirname, 'modules'))
            .filter((file) => file.endsWith('.js'))
            .map((file) => file.slice(0, -3));
        Object.keys(config.modules.enabled).forEach((mod) => {
            if(availableModules.includes(config.modules.enabled[mod])){
                config.modules.loaded[mod] = require(`./modules/${config.modules.enabled[mod]}`);
            }else{
                console.log(`Module not found: ${config.modules.enabled[mod]}`);
            }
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

const updateConfig = (fields) => {
    const settingsFile = getConfig();

    // Only settings which already exist in the base settings file can be
    // updated. This stops request data adding new settings (eg. secrets).
    const baseSettingsFile = path.join(__dirname, '../config', 'settings.json');
    const baseSettings = JSON.parse(fs.readFileSync(baseSettingsFile, 'utf8'));

    // Settings held in the local settings file (eg. secrets) are managed by
    // the server only and must never be updated from request data.
    const localSettingsFile = path.join(__dirname, '../config', 'settings-local.json');
    let localSettings = {};
    if(fs.existsSync(localSettingsFile)){
        localSettings = JSON.parse(fs.readFileSync(localSettingsFile, 'utf8'));
    }

    _.forEach(fields, (value, key) => {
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
        // Skip settings which don't exist in the base settings file or are
        // held in the server-managed local settings file (eg. secrets)
        if(!Object.prototype.hasOwnProperty.call(baseSettings, key) ||
            Object.prototype.hasOwnProperty.call(localSettings, key)){
            return;
        }
        settingsFile[key] = value;
    });

    // delete any settings
    delete settingsFile.customCss_input;
    delete settingsFile.footerHtml_input;
    delete settingsFile.googleAnalytics_input;

    if(fields.emailSecure === 'on'){
        settingsFile.emailSecure = true;
    }else{
        settingsFile.emailSecure = false;
    }

    if(fields.emailPort){
        settingsFile.emailPort = parseInt(fields.emailPort);
    }

    if(fields.productsPerRow){
        settingsFile.productsPerRow = parseInt(fields.productsPerRow);
    }

    if(fields.productsPerPage){
        settingsFile.productsPerPage = parseInt(fields.productsPerPage);
    }

    // Keep the server-managed local settings (eg. secrets) out of the base
    // settings file. They are only ever written by updateConfigLocal().
    Object.keys(localSettings).forEach((key) => {
        delete settingsFile[key];
    });

    // write base settings file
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
