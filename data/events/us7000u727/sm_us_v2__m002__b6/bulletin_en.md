# Rapid landslide bulletin: M 7.1 - East of Hokkaido, Japan

Issued 2026-12-18 15:12 UTC by rapidls version 1.0.0. This is an automatic model estimate, not a field or satellite observation. It was made and issued by the automatic system without human checking.

A Chinese version of this bulletin is made with it (Chinese text machine-written, not reviewed by a native speaker).

**NOT RELIABLE HERE: mostly outside the conditions of the training earthquakes. 75.3 % of the shaken land lies outside their range in at least one input (mainly distance to active faults). The model is extrapolating; the map and the area estimate should not be used for decisions.**

## Earthquake (USGS)

| Item | Value |
|---|---|
| USGS event | us7000u727 |
| Origin time (UTC) | 2026-12-18 12:54:45 |
| Magnitude | 7.1 (mww) |
| Depth (km) | 79.7 |
| Epicentre | 44.026° N, 147.608° E |
| Region | East of Hokkaido, Japan |
| ShakeMap used | version 2 (source us, status automatic), updated 2026-12-18 14:58:02 UTC, downloaded 2026-12-18 15:09:32 UTC |
| Highest intensity on the ShakeMap (MMI) | 6.6 |

Nearest towns to the epicentre (GeoNames town list, at any intensity):

| Town | Distance (km) | Recorded population | Intensity (MMI) |
|---|---|---|---|
| Shikotan | 75 | 2,100 | 5.8 |
| Kuril'sk | 135 | 1,607 | 5.6 |
| Otrada | 139 | 3,215 | 5.0 |
| Yuzhno-Kurilsk | 140 | 7,777 | 5.6 |
| Nemuro | 181 | 31,223 | 5.2 |

## What this bulletin shows

Three maps from one model, for 90 m cells:

- Baseline map: the relative likelihood with the same weak shaking everywhere (PGV 5.6 cm/s, about the level at the edge of the MMI 5 area). It shows what terrain, rock, land cover and climate alone say.
- After map: the relative likelihood with the shaking of this earthquake.
- Change map: how many times higher the model's odds of a landslide are with this earthquake's shaking than with the weak reference shaking (after map against baseline map). It compares two model runs; it is not an observed effect of the earthquake.

A value here is a relative likelihood score that at least half of a cell lies inside an earthquake-triggered landslide; it is not a calibrated probability. All figures are counted on land where the ShakeMap intensity is MMI 5.0 or higher (4,558 km²).

These values are relative likelihoods, not shown to be calibrated: read the maps, the tables and the object lists as a ranking.

Status of the change map: ranking within an earthquake supported by held-out data; size of the change and change classes not confirmed. In tests on past earthquakes the shaking improved the ranking of places within an earthquake (gain in ranking skill), and among equally steep slopes the landslide cells were the more strongly shaken ones. These two tests do not show how large the change is (see the change table and "How good is this model").

The terrain layers of this large area were built in 2 tiles to stay within the computer's memory; the topographic wetness index can differ slightly near tile edges (rule V2-A8).

## After map: relative likelihood under this earthquake

![After map](after.png)

| Class | Relative likelihood | Area before (km²) | Area after (km²) | Share of the area after (%) | Landslide cells found in this class in past tests (%) |
|---|---|---|---|---|---|
| low | below 0.005 | 4,552 | 4,549 | 99.81 | 0.28 |
| moderate | 0.005 to 0.01 | 5 | 7 | 0.16 | 0.84 |
| elevated | 0.01 to 0.02 | 1 | 1 | 0.02 | 1.71 |
| high | 0.02 and above | 0 | 0 | 0.01 | 3.32 |

The last column is the share of cells that really were landslide cells when the after map was tested on 18 past earthquakes, each one held out in turn. In those tests the share rose from class to class.

## Change between the two model runs (this earthquake's shaking vs the weak reference shaking)

![Change map](change.png)

| Change class | Odds after divided by odds before | Area (km²) | Share of the area (%) | Landslide cells found in this class in past tests (%) |
|---|---|---|---|---|
| little or no change | below 1.5 | 3,308 | 72.57 | 0.15 |
| raised | 1.5 to below 3 | 1,250 | 27.43 | 1.89 |
| strongly raised | 3 and above | 0 | 0.00 | 0.60 |

In past tests the share of landslide cells did NOT rise from change class to change class (last column; cells of all held-out earthquakes pooled). The size of the change where shaking is strongest is therefore not confirmed by past earthquakes, although the direction of the change passed its tests.

Area in a higher class on the after map than on the baseline map: 3 km² (0.1 % of the area). Area by class before (rows) and after (columns), in km²:

| Class before | low after | moderate after | elevated after | high after |
|---|---|---|---|---|
| low | 4,549 | 3 | 0 | 0 |
| moderate | 0 | 4 | 0 | 0 |
| elevated | 0 | 0 | 1 | 0 |
| high | 0 | 0 | 0 | 0 |

## Baseline map: before the earthquake

![Baseline map](baseline.png)

The baseline map is not a map of rain-triggered landslides. It is the same earthquake-landslide model with the earthquake's own pattern of shaking removed.

## Main zones in the high class of the after map and in the change class "strongly raised"

No cell is both in the high class of the after map and in the change class "strongly raised".

## Estimated total landslide area

Estimated area of landslide cells with this earthquake's shaking: 1.5 km², with a range of 0.1 to 7.8 km². With the reference shaking everywhere the same model gives 1.3 km².

The range multiplies the estimate by 0.07 and 5.07, the 5th and 95th percentile of observed divided by predicted area in the 18 held-out tests (cells with MMI 5 or higher). Those tests covered only the mapped part of each earthquake area, so the range is a guide and not a tested interval. The figure counts 90 m cells that are at least half landslide; many smaller landslides are not counted.

The model does not know in advance how many landslides an earthquake will cause: in past tests the after map did not follow the differences between earthquakes clearly better than the baseline map. The difference between the two totals above is what the model assumes, not a tested result.

## Towns and main roads

None of the 4 towns counted has a high-class cell of the after map within 2 km. The towns counted are the towns of the GeoNames town list that lie inside the map and have ShakeMap intensity MMI 5.0 or higher at the town; the nearest-towns table above is taken from the same list but shows only the towns nearest to the epicentre, whatever their intensity.

Main roads (OpenStreetMap: motorway, trunk, primary, secondary), length in the two upper classes before and after:

| Road type | Total in area (km) | Elevated before (km) | Elevated after (km) | High before (km) | High after (km) |
|---|---|---|---|---|---|
| motorway | 8 | 0.0 | 0.0 | 0.0 | 0.0 |
| trunk | 55 | 0.0 | 0.0 | 0.0 | 0.0 |
| primary | 69 | 0.0 | 0.0 | 0.0 | 0.0 |
| secondary | 58 | 0.0 | 0.0 | 0.0 | 0.0 |

## Villages, road segments and possible river-blockage points

Applicability check (not validated for models of version 2; not a measure of skill): 75.3 % of the shaken land is outside the training range in at least one input (level: NOT RELIABLE, mostly outside the training conditions). The tested skill of the model is under "How good is this model". Every value in these lists is a relative likelihood, not shown to be calibrated; read it as a ranking.

Villages and other populated places (GeoNames, feature class P, all sizes; historical, abandoned and destroyed places left out). Value: the 90th percentile of the after-map relative likelihood over the map's land within 1 km of the place. 286 of 331 places inside the map have such land; the 10 highest are shown; the full list is the village list (CSV file) made with this bulletin.

| Rank | Place | Country | GeoNames code | Value | Cells | Recorded population |
|---|---|---|---|---|---|---|
| 1 | Zalivnaya | RU | PPL | 0.0050 | 148 | not recorded |
| 2 | Yokoma | JP | PPL | 0.0047 | 179 | not recorded |
| 3 | Pon'atoiya | JP | PPL | 0.0038 | 285 | not recorded |
| 4 | Nazarovo | RU | PPL | 0.0032 | 385 | not recorded |
| 5 | Vodopadnaya | RU | PPL | 0.0032 | 3 | not recorded |
| 6 | Toshunbetsu | JP | PPL | 0.0030 | 170 | not recorded |
| 7 | Rudnaya | RU | PPL | 0.0028 | 310 | not recorded |
| 8 | Odaito | JP | PPL | 0.0026 | 107 | not recorded |
| 9 | Seikarahoru | JP | PPL | 0.0026 | 367 | not recorded |
| 10 | Krutenki | RU | PPL | 0.0025 | 505 | not recorded |

26 places inside the map are marked by GeoNames as historical, abandoned or destroyed (codes PPLH, PPLQ, PPLW, PPLCH); they are not places where people live and are left out of the list.

Road segments (OpenStreetMap motorway to tertiary, cut into pieces of at most 1 km). Value: the 90th percentile of the after-map relative likelihood over the map's land within 100 m of the segment. 808 of 1,107 segments have such land; the 10 highest are shown; the full list is the road-segment list (CSV file) made with this bulletin. © OpenStreetMap contributors (ODbL).

| Rank | Road | Class | Length (km) | Value | Cells | Midpoint |
|---|---|---|---|---|---|---|
| 1 | 64К-12 | tertiary | 0.03 | 0.0100 | 5 | 43.887° N, 145.625° E |
| 2 | 64К-12 | tertiary | 0.25 | 0.0098 | 3 | 43.889° N, 145.626° E |
| 3 | National Highway Route 244 | trunk | 0.40 | 0.0050 | 15 | 43.611° N, 145.185° E |
| 4 | 64К-12 | tertiary | 0.78 | 0.0048 | 17 | 44.016° N, 145.813° E |
| 5 | 中春別床丹線 | secondary | 0.07 | 0.0040 | 6 | 43.471° N, 145.219° E |
| 6 | 中春別床丹線 | secondary | 0.15 | 0.0038 | 10 | 43.472° N, 145.219° E |
| 7 | 64К-12 | tertiary | 0.90 | 0.0035 | 34 | 43.884° N, 145.612° E |
| 8 | 64К-12 | tertiary | 0.90 | 0.0031 | 35 | 43.878° N, 145.606° E |
| 9 | unnamed | tertiary | 0.14 | 0.0031 | 8 | 43.456° N, 145.184° E |
| 10 | 64К-12 | tertiary | 0.90 | 0.0030 | 32 | 43.886° N, 145.622° E |

Possible river-blockage points (model-implied; runout and damming are not modelled; not validated). A slope unit is all land that drains (steepest-descent flow, D8, on the terrain model) to one channel reach, from a channel head or a confluence to the next confluence; channels have at least 1 km² contributing area. A unit is high when its mean value is at or above the 90th percentile of the units with MMI 5 or higher; its point is the channel cell that the unit's highest-value cell first reaches, kept when that cell lies within 500 m flow distance. The threshold is relative to this earthquake: the high units are always the top 10 % of its units, even when all values are low, so a listed point does not mean that a blockage is likely. 2,071 units have MMI 5 or higher (median size 245.0 cells, 90th percentile 578.0 cells; listed units: median 254.0 cells). 126 points; the 10 highest are shown; the full list is the river-blockage list (CSV file) made with this bulletin.

| Rank | Location | Unit mean value | Unit area (km²) | Contributing area (km²) | Flow distance (m) |
|---|---|---|---|---|---|
| 1 | 44.403° N, 146.063° E | 0.0024 | 0.28 | 9.3 | 132 |
| 2 | 44.391° N, 146.038° E | 0.0023 | 1.73 | 1.3 | 278 |
| 3 | 44.399° N, 146.035° E | 0.0021 | 2.28 | 2.3 | 207 |
| 4 | 44.430° N, 146.073° E | 0.0021 | 2.63 | 6.9 | 278 |
| 5 | 44.338° N, 146.008° E | 0.0019 | 1.57 | 17.1 | 273 |
| 6 | 44.037° N, 145.720° E | 0.0018 | 0.11 | 3.3 | 181 |
| 7 | 44.361° N, 146.020° E | 0.0018 | 4.70 | 12.3 | 427 |
| 8 | 43.616° N, 145.188° E | 0.0017 | 1.40 | 57.4 | 229 |
| 9 | 43.738° N, 145.493° E | 0.0016 | 1.22 | 1.1 | 388 |
| 10 | 43.737° N, 145.472° E | 0.0015 | 2.01 | 13.7 | 67 |

## How good is this model

- After map, tested on 18 past earthquakes, each held out in turn: median AUC 0.753 (range 0.52 to 0.92). Baseline map on the same cells: median AUC 0.730.
- External blind test (v4 study): on 27 earthquakes that this model had not seen, its after map ranked landslide cells with a median AUC of 0.767, scored on 30 m labelled cells. This is the only test of this model on earthquakes that played no part in its development.
- Shaking added to ranking skill: median gain in AUC 0.021 (95 % bootstrap interval 0.008 to 0.045; positive in 16 of 18 earthquakes).
- Among equally steep slopes, were landslide cells the more strongly shaken ones? Median score 0.707 (95 % bootstrap interval 0.680 to 0.745; 0.5 means no; above 0.5 in 16 of 18 earthquakes).
- Brier score compared with a model using slope alone: median 0.009673 against 0.009618 (lower is better). Unfavourable: the after map's Brier score is higher (worse) than that of slope alone, so its values are not better calibrated than slope alone.
- Between earthquakes: rank correlation of predicted with observed share of landslide cells 0.03 for the after map and 0.15 for the baseline map (difference -0.12, 95 % bootstrap interval -0.40 to 0.15; 18 earthquakes). Unfavourable: between earthquakes the after map followed the differences in the share of landslide cells less well than the baseline map did.
- The three intervals above are percentile bootstrap intervals that resample the 18 earthquakes; with so few earthquakes they are approximate and do not have exactly 95 % coverage.
- The model is built so that stronger shaking can never lower the relative likelihood. A rise on the change map is therefore partly built in; the two shaking tests above (gain in ranking skill; equally steep slopes) say how far past earthquakes agree with it.
- The training ShakeMaps are final retrospective maps. A ShakeMap issued soon after an earthquake can change, and the maps change with it.

## Is this place like the training earthquakes?

NOT RELIABLE HERE: mostly outside the conditions of the training earthquakes. 75.3 % of the shaken land lies outside their range in at least one input (mainly distance to active faults). The model is extrapolating; the map and the area estimate should not be used for decisions.

| Input | Share of the shaken land outside the training range (%) |
|---|---|
| distance to active faults | 74.4 |
| slope | 1.4 |
| topographic wetness (CTI) | 0.3 |
| profile curvature | 0.2 |
| plan curvature | 0.2 |

The training range of each input is the middle 99 % of the values in the training earthquakes; 8.5 % of the training cells themselves fall outside it. Below 15 % outside is read as within the training conditions, 15 to 50 % as a warning, 50 % or more as not reliable. This check looks at each input on its own and has not itself been validated, also not for models of version 2; it is not a measure of the map's skill.

## Caveats

- The change is a comparison of two model runs. Nobody can observe the same slope without the earthquake.
- Most training areas were mapped only where landslides occurred, so the model has seen little weakly shaken ground. The baseline map is partly the model carried down to weak shaking.
- Aftershocks can trigger more landslides and are not included.
- Later rain and snowmelt can trigger landslides on slopes weakened by the earthquake; this is not included.
- The maps do not model where landslide material travels, whether it blocks rivers, or dammed lakes.
- Land cover is from 2021 and terrain from a 90 m model; local conditions can differ.
- This is a model estimate. It must not replace field or satellite assessment.
- Places and roads missing from GeoNames or OpenStreetMap are missing from the lists; their completeness differs from country to country. The river-blockage points are a model-implied screening list, not a hazard assessment of landslide dams.

## Sources

USGS ComCat and ShakeMap; Copernicus GLO-90 DEM; GLiM lithology; GEM Global Active Faults; ESA WorldCover 2021; CHELSA V2.1 precipitation; GeoNames (CC BY 4.0); OpenStreetMap contributors (ODbL). Model: bounded logistic regression (version 2), model m002, trained on 18 earthquakes, file hash 92eccec03528.

---

## Licence and data credits

Added by RapidLS Live when this copy of the bulletin of event us7000u727 (revision sm_us_v2__m002__b6) was published. Above it is the bulletin text as the tool wrote it.

- Earthquake and shaking data: U.S. Geological Survey (USGS ComCat and ShakeMap).
- Terrain: produced using Copernicus WorldDEM-90 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.
- Land cover: © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium (CC BY 4.0, https://creativecommons.org/licenses/by/4.0/; modified: resampled to 90 m and used as a model input).
- Precipitation: CHELSA V2.1 (Karger et al. 2017, 2021; CC0 1.0).
- Lithology: GLiM, Hartmann, J. and Moosdorf, N. (2012), The new global lithological map database GLiM, G3, doi:10.1029/2012GC004370.
- Active faults: GEM Global Active Faults Database, Styron and Pagani (2020), CC BY-SA 4.0 (distance to faults used as a model input).
- Places: GeoNames (https://www.geonames.org), CC BY 4.0.
- Roads: © OpenStreetMap contributors, available under the Open Database License, https://www.openstreetmap.org/copyright
- Model m002 was trained on inventories from the USGS Open Repository of Earthquake-Triggered Ground-Failure Inventories (Schmitt et al. 2017, https://doi.org/10.5066/F7H70DB4) and their original authors.
- Chinese text uses an embedded subset of the Microsoft YaHei font (© 2024 Microsoft Corporation; portions © 2024 Beijing Founder Electronics Co. Ltd.); the font is not covered by the CC BY-SA 4.0 licence of these maps and bulletins.
- Maps and bulletins: automatic model estimates (relative likelihood, not a calibrated probability), licensed under CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/).
