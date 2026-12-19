'use strict'
const assert = require('node:assert/strict')

module.exports = ({ test, visit, phone }) => {
  const fits = async (page) =>
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'Academy extends past the viewport'
    )
  test('Academy carries a phone preview into a lesson, saves guest progress and restores the next exercise', async () => {
    const page = await visit('learn.html', { viewport: phone })
    await page.waitForSelector('#sample svg')
    assert.equal(await page.locator('#course option').count(), 6)
    assert.equal(await page.locator('#syllabus a').count(), 3)
    for (const id of ['aerospace', 'electrical', 'chemistry', 'validation', 'cad']) {
      await page.selectOption('#course', id)
      await page.waitForSelector('#sampleInput[data-course="' + id + '"]')
      const before = await page.locator('#sample').innerHTML()
      await page.press('#sampleInput', 'ArrowRight')
      assert.notEqual(await page.locator('#sample').innerHTML(), before)
      await fits(page)
    }
    assert.match(await page.textContent('#sampleReading'), /2\.1 mm.*12\.474 g/)
    await page.click('#begin')
    await page.waitForURL('**/learn.html#cad/1')
    assert.equal(await page.inputValue('#answer'), '2.1')
    await page.click('#check')
    assert.match(await page.textContent('#feedback'), /below target/)
    await page.click('#worked summary')
    assert.match(await page.innerText('#worked p'), /8.1 g/)
    await page.click('#retry')
    assert.equal(await page.inputValue('#answer'), '2')
    await page.fill('#answer', '5')
    await page.press('#answer', 'Enter')
    await page.waitForSelector('#next')
    assert.equal(await page.innerText('#score'), '1 / 18')
    await fits(page)
    await page.goto(new URL('learn.html', page.url()).href)
    await page.waitForSelector('#begin[href="#cad/2"]')
    assert.equal(await page.innerText('#begin'), 'Resume course')
    await page.click('#begin')
    await page.waitForURL('**/learn.html#cad/2')
    await page.reload()
    await page.waitForSelector('#answer')
    assert.equal(await page.innerText('#score'), '1 / 18')
    await fits(page)
    assert.deepEqual(page.problems, [])
    await page.close()
  })
  test('All 18 Academy exercises work in sequence and results link back to missed work', async () => {
    const page = await visit('learn.html#foundations')
    await page.waitForURL('**/learn.html#foundations/1')
    await page.click('#check')
    const answers = {
      foundations: [10, 54, 1],
      aerospace: [12, 240, 2],
      cad: [5, 1.35, 0],
      electrical: [25.2, 0.6, 1],
      chemistry: [250, 20.9, 2],
      validation: [2, 5, 0],
    }
    for (const [course, values] of Object.entries(answers)) {
      for (const [i, value] of values.entries()) {
        await page.waitForURL('**/learn.html#' + course + '/' + (i + 1))
        await page.waitForSelector(
          '#steps a[aria-current=step][href="#' + course + '/' + (i + 1) + '"]'
        )
        if (i === 2) await page.check('input[name=choice][value="' + value + '"]')
        else await page.fill('#answer', String(value))
        await page.click('#check')
        assert.match(await page.innerText('#feedback'), /Correct\./, course + ' ' + i)
        await page.click('#next')
      }
    }
    await page.waitForSelector('#summary')
    assert.match(await page.innerText('#result'), /17 were correct/)
    await page.click('#reviewLessons a')
    await page.waitForURL('**/learn.html#foundations/1')
    assert.equal(await page.innerText('#score'), '18 / 18')
    await fits(page)
    assert.deepEqual(page.problems, [])
    await page.close()
  })
  test('Academy plays the preview on demand and keeps CSIA practice apart from core progress', async () => {
    const page = await visit('learn.html', { viewport: phone })
    await page.click('#playPreview')
    await page.waitForFunction(() => document.getElementById('sampleInput').valueAsNumber > 4)
    await page.click('#playPreview')
    assert.equal(await page.getAttribute('#playPreview', 'aria-label'), 'Play flight preview')
    await page.click('#caseLink')
    await page.waitForSelector('#caseCheck')
    await page.click('#caseCheck')
    assert.match(await page.innerText('#caseFeedback'), /80 mΩ/)
    await page.click('#casePack')
    assert.match(await page.innerText('#caseGap'), /91.5 mV/)
    await page.fill('#caseBound', '46')
    await page.click('#caseCheck')
    assert.equal(await page.innerText('#caseCheck'), 'Check setup')
    await page.fill('#caseBound', '45')
    await page.click('#caseCheck')
    await page.click('#caseCheck')
    await page.reload()
    await page.waitForSelector('#caseChoices button')
    assert.equal(await page.innerText('#caseStep'), 'EXERCISE 2 OF 5')
    await page.click('#caseChoices button')
    assert.match(await page.innerText('#caseFeedback'), /timestamp/)
    for (const answer of [2, 0, 3, 1]) {
      await page.locator('#caseChoices button').nth(answer).click()
      await page.click('#caseCheck')
      await fits(page)
    }
    await page.waitForSelector('#caseOpen[href="diagnosis.html"]')
    assert.equal(await page.innerText('#score'), '0 / 18')
    await page.click('#caseReset')
    await page.waitForSelector('#caseBus[aria-pressed="true"]')
    assert.deepEqual(page.problems, [])
    await page.close()
  })
}
