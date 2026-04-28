const puppeteer = require('puppeteer');

(async () => {
    try {
        const browser = await puppeteer.launch({ headless: 'new' });
        const page = await browser.newPage();
        await page.goto('http://localhost:3000', { waitUntil: 'networkidle0' });
        
        // Wait for login page
        await page.waitForSelector('#tab-signup');
        
        console.log("Clicking sign up tab...");
        await page.click('#tab-signup');
        
        await page.type('#auth-username', 'puppeteer_test');
        await page.type('#auth-password', 'secret');
        
        console.log("Submitting form...");
        await page.click('#auth-submit-btn');
        
        // Wait for navigation or toast
        await page.waitForTimeout(2000);
        
        const toast = await page.$eval('.toast', el => el.innerText).catch(() => null);
        console.log("Toast message:", toast);
        
        const nav = await page.$eval('#main-nav', el => el.style.display).catch(() => null);
        console.log("Nav display:", nav);
        
        await browser.close();
    } catch (e) {
        console.error(e);
        process.exit(1);
    }
})();
