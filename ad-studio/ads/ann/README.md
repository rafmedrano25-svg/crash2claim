# Ann shorts (9:16)

Source: the approved edit `Claude_Edit_Anna_.mp4` (Emma already removed), converted to a stabilized
1920x1080 studio source with `python3 -m studio.strip_source media/ann/edit/ann_edit.mp4 media/ann/edit/ann_edit_studio.mp4 --strip 437,0,404,720`.

| File | Suggested title | Hook |
|---|---|---|
| Ann_Short1_Pickup_Truck.mp4 | Hit by a Pickup Truck With My Grandkids in the Car | "It's like the world exploded." |
| Ann_Short2_Four_Grandkids.mp4 | Holding My Four Grandkids After the Crash | "Fear that my grandkids were going to be injured or not survive…" |
| Ann_Short3_Drunk_Driver.mp4 | The Driver Who Hit Us Was Drunk | "The gentleman who hit us was drunk." |
| Ann_Short4_Guilt.mp4 | The Guilt No One Talks About After a Crash | "It's okay to cry. I cried for weeks afterwards." |

Render: `python3 -m studio.render ads/ann/<ad>.json --out output/ann/shorts`, then
`python3 -m studio.hooks output/ann/shorts/<id>.mp4 --style impact --out "output/ann/Ann Shorts/<name>.mp4"`.

Cut points in `participants/ann/shorts.json` were checked by transcribing each bite on its own;
`exact_in`/`exact_out` stop the engine from moving them. The insurance section is left out on purpose.
End-card disclaimer is neutral: it makes no claim about whether Ann used the attorney connection service.

## Permanent reference

These four configs and `_base.json` are the approved reference for **Crash2Claim V2 Impact — Ann
Standard**. Do not edit them. New shorts start from `templates/ann-standard/` (see `STANDARD.md`
there). Their resolved values, EDLs and deliverable hashes are frozen in
`templates/ann-standard/reference/`.
