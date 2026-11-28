const scrapedin = require('@mvegter/scrapedin');
const { logger } = require('../utilities');
const fs = require('fs');
const path = require('path');

const COOKIES_PATH = path.resolve(__dirname, '..', '..', 'cookies', 'linkedin.json');

const cleanupProfile = async (rawData) => {
  const data = {};
  for (const key of Object.keys(rawData)) {
    switch (key) {
      case 'positions':
        data.positions = [];
        for (let i = 0; i < rawData.positions.length; i++) {
          const position = rawData.positions[i];
          if (position['roles']) {
            for (let j = 0; j < position.roles.length; j++) {
              const role = position.roles[j];
              data.positions.push({
                title: role.title,
                link: position.link,
                url: position.url,
                companyName: position.companyName,
                location: role.location,
                description: role.description,
                date: `${role.date1} - ${role.date2}`,
              });
            }
          } else {
            data.positions.push(position);
          }
        }
        break;
      default:
        data[key] = rawData[key];
        break;
    }
  }

  if (data.profile?.summary) {
    data.profile.summary = data.profile.summary.replace('...\nsee more', '');
    data.profile.summary = data.profile.summary.replace('…\nsee more', '');
  }

  for (const key of Object.keys(data)) {
    switch (key) {
      case 'positions':
        for (const position of data.positions) {
          if (position.title) {
            position.title = position.title.replace('Titel\n', '');
          }
          if (position.companyName) {
            position.companyName = position.companyName.replace('Bedrijfsnaam\n', '');
            position.companyName = position.companyName.replace('Part-time', '');
            position.companyName = position.companyName.replace('Full-time', '');
            position.companyName = position.companyName.replace('Internship', '');
          }
          if (position.description) {
            position.description = position.description.replace('\nsee less', '');
            position.description = position.description.replace('\nminder weergeven', '');
          }
          if (position.date) {
            position.date = position.date.replace('heden', 'current');
          }
        }
        break;
      default:
        // Do nothing
        break;
    }
  }

  return data;
};

const assertPositionsComplete = (positions) => {
  if (positions.length === 0) {
    throw new Error('LinkedIn | Scraper returned no positions');
  }
  const incomplete = positions.filter((p) => !p.title || !p.companyName || !/\d{4}/.test(p.date));
  if (incomplete.length > 0) {
    throw new Error(`LinkedIn | Scraper returned incomplete positions: ${JSON.stringify(incomplete)}`);
  }
};

const scrapeProfile = async (username) => {
  const puppeteerArgs = {};
  if (process.arch === 'arm') {
    puppeteerArgs.executablePath = '/usr/bin/chromium-browser';
  }

  let cookies;
  const tryScrape = async () => {
    const isHeadless = Boolean(cookies);
    const mode = isHeadless ? 'using cookies' : 'browser will open for 2FA if needed';
    logger.info(`LinkedIn | Logging into LinkedIn (${mode})`);
    const profileScraper = await scrapedin({
      email: process.env.LINKEDIN_EMAIL,
      password: process.env.LINKEDIN_PASSWORD,
      cookies,
      cookiesPath: COOKIES_PATH,
      puppeteerArgs,
      hasToLog: true,
      isHeadless,
    });
    logger.info('LinkedIn | Crawling profile of: %s', username);
    const rawData = await profileScraper(`https://www.linkedin.com/in/${username}/?locale=en_US`);
    if (!rawData || !rawData.profile || !rawData.profile.name) {
      throw new Error('scraped profile data is empty');
    }
    logger.info('LinkedIn | Parsing data of: %s', username);
    const data = await cleanupProfile(rawData);
    assertPositionsComplete(data.positions);
    logger.info('LinkedIn | Done parsing data of: %s', username);
    return data;
  };

  if (fs.existsSync(COOKIES_PATH)) {
    try {
      cookies = JSON.parse(fs.readFileSync(COOKIES_PATH));
      logger.info('LinkedIn | Using saved cookies');
      return await tryScrape();
    } catch (error) {
      const isAuthError = error.message.includes('authwall') ||
                          error.message.includes('expired') ||
                          error.message.includes('empty');
      if (!isAuthError) {
        throw error;
      }
      logger.info('LinkedIn | Cookies expired, retrying with fresh login...');
      fs.unlinkSync(COOKIES_PATH);
    }
  }

  // No cookies or expired cookies — login fresh (non-headless for 2FA)
  cookies = undefined;
  return tryScrape();
};

module.exports = async () => scrapeProfile('martijnvegter');
