// A(z) `en` katalógus: mag + bérlő, egyesítve (studio-packaging D3). ⚠ Egyetlen modul, amit a
// `request.ts` EGY dinamikus importtal tölt — két külön import a lap-folyam sorrendjét elmozdította
// (mérve 2026-10-04, `check:azonossag`: 61 lap RSC-sorrendje változott, a tartalom nem).
import mag from '../../../messages/mag/en.json';
import berlo from '../../../messages/tenant/en.json';
import { egyesit } from '../egyesit';

export default egyesit(mag, berlo);
