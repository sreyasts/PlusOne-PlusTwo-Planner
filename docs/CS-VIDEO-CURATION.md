# Computer Science video review

Use the Kerala DHSE grade, exam term, syllabus edition and outcomes from the [study catalog](../src/data/cs-study-catalog.json). Plus One regular Computer Science uses the revised Python syllabus. Reuse a legacy resource only for an individually verified overlapping outcome. Plus Two Computer Science and Computer Applications have separate syllabi. [SCERT revised Plus One textbooks](https://scert.kerala.gov.in/hss-2026/) · [Plus Two Computer Science textbooks](https://samagra.kite.kerala.gov.in/)

## Select a candidate

1. Look for instruction in Malayalam that covers the exact outcome and gives a correct example. Prefer the same instructor for connected topics when it helps students follow a lesson.
2. Prefer current and previous calendar-year uploads. A slightly older upload can fill a verified gap. Exclude videos four or more years old.
3. Record the raw public views, likes, comments, publication date and duration as observed, with the source and observation date. Use engagement to choose what to review first. Publish the resources based on syllabus fit, instructional quality and usable length. Creator analytics require authorization for audience watch time and retention. Follow YouTube’s API data retention and derived-metrics policies. [Video metadata](https://developers.google.com/youtube/data/reference/rest/v3/videos) · [Analytics authorization](https://developers.google.com/youtube/reporting/guides/authorization) · [YouTube Developer Policies](https://developers.google.com/youtube/terms/developer-policies)
4. Verify the spoken language, exact start and end, and any on-screen code or calculations. Use a whole short lesson when it fits, or select a continuous range that contains an explanation and an example. Check the boundary with the official player. Keep the note and exercise available if the video becomes unavailable.
5. Increment the catalog revision when publishing changed lessons or questions so saved sprints recalculate with the updated materials.

Run `node scripts/verify-cs-video-links.mjs` before publishing. This checks each unique source against YouTube's metadata endpoint. Review language, timestamps and examples separately.

## Lessons still using notes and practice

- Plus One includes digital footprints, tuple unpacking and search, set operations, and e-waste.
- Plus Two includes handling a PHP form request, confidentiality and integrity, JavaScript form validation, and looping over a PHP array.

Check the exact task listed in the catalog before replacing any of these study steps with a video. For example, a set lesson that demonstrates only unions does not cover the planned comparison of unions, intersections and differences.

## Copy into Gemini or Ask YouTube

```text
Review this public YouTube video for a Kerala DHSE Computer Science study session.

Video URL:
Grade and exam term:
SCERT syllabus edition:
Target topic IDs and outcomes:
Available minutes:

First state whether you can inspect the spoken audio, a timestamped transcript and the on-screen examples. Identify the main language of instruction. Use only material you can inspect. If a source is unavailable, say so.

Map each target outcome to an exact continuous start and stop time in HH:MM:SS and explain what is taught in that range. Provide evidence in your own words from near both boundaries. Flag promotions, long pauses, topic changes, technical errors, outdated syllabus material, missing prerequisites and outcomes that are not taught. Treat Plus One regular Python and legacy C++ as separate curricula.

For each matched outcome, propose a short review range and, where useful, a longer worked lesson. State the minutes for each. Leave unavailable times blank rather than guessing. Suggest one original recall or code-tracing question with an answer. Finish with the spots a Malayalam-speaking reviewer should check before publishing. Only report public statistics from a supplied dated snapshot. State that creator watch time is unavailable unless authorized analytics are supplied.
```

Use the output as a draft. Verify boundaries and technical claims against the source before recording catalog entries. Ask YouTube is available on eligible videos. Gemini’s documented YouTube URL input is a preview and its availability and limits can change. This workflow uses public video links and curriculum outcomes without student details. [Ask YouTube](https://support.google.com/youtube/answer/14110396) · [Gemini video understanding](https://ai.google.dev/gemini-api/docs/video-understanding#youtube)
