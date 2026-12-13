import Link from 'next/link';
import { getMe } from '@/lib/auth';
import { Wm, Seal } from '@/components/Marks';
import { HERO_SVG } from '@/components/heroSvg';
import { paymentsEnabled } from '@/lib/site';

export default async function Home() {
  const { profile } = await getMe();
  const paid = paymentsEnabled();
  return (
    <>
      <div className="band hero wz">
        <Wm style={{ color: '#fff', opacity: 0.06, width: 'min(560px,70vw)', aspectRatio: '377/340', left: -90, bottom: -110, transform: 'rotate(-12deg)' }} />
        <Seal style={{ color: '#fff', opacity: 0.1, width: 170, height: 170, top: -40, right: '38%', transform: 'rotate(14deg)' }} />
        <Wm kind="mark" style={{ color: '#fc7300', opacity: 0.18, width: 90, aspectRatio: '377/197', top: 24, left: '4%', transform: 'rotate(10deg)' }} />
        <div className="wrap">
          <div className="heroGrid">
            <div>
              <h1>حصص مصورة لثانوية عامة ومواد الجامعة، بالترتيب ومع الحلول</h1>
              <p>{paid ? 'سجّل، اختار ثانوية عامة أو جامعتك، واشترك في المادة اللي محتاجها.' : 'سجّل، اختار ثانوية عامة أو جامعتك، والمدرس يفتح لك موادك بإيميلك.'} كل مادة فيها الحصص الكاملة والـPDF والحل وفيديو الحل، ومراجعات الكويز والميد والفاينل، والكتب وبنوك الأسئلة.</p>
              <div className="acts">
                {profile ? (
                  <Link className="btn" href="/subjects">كمّل مذاكرة</Link>
                ) : (
                  <>
                    <Link className="btn" href="/login?tab=up">اعمل حساب</Link>
                    <Link className="btn ghost" href="/login">تسجيل الدخول</Link>
                  </>
                )}
              </div>
            </div>
            <div dangerouslySetInnerHTML={{ __html: HERO_SVG }} />
          </div>
          <div className="feats">
            <div><b>حصص كاملة</b>من ساعتين لـ6 ساعات بجودة عالية</div>
            <div><b>PDF وحلول</b>وفيديو حل لكل حصة</div>
            <div><b>مراجعات</b>للكويز والميد والفاينل</div>
            <div><b>شات مع التيم</b>اكتب أو ابعت صورة أو فويس</div>
          </div>
        </div>
      </div>
      <div className="band wz" style={{ background: 'var(--soft)' }}>
        <Seal style={{ color: 'var(--ink)', opacity: 0.08, width: 220, height: 220, bottom: -70, left: '3%', transform: 'rotate(-10deg)' }} />
        <div className="wrap">
          <h2>تبدأ في 4 خطوات</h2>
          <div className="steps">
            <div><b>اعمل حساب</b>باسمك ورقم موبايلك</div>
            <div><b>اختار مرحلتك</b>ثانوية عامة أو جامعتك، وهتظهرلك موادها بس</div>
            {paid ? <div><b>اشترك في المادة</b>بالشهر أو بالترم بخصم</div> : <div><b>ابعت إيميلك للمدرس</b>وهو يفتح لك المادة</div>}
            <div><b>ذاكر واسأل</b>حصص وحلول ومراجعات، ولو وقفت اسأل</div>
          </div>
        </div>
      </div>
      <div className="band askBand wz">
        <Wm style={{ color: '#fff', opacity: 0.13, width: 340, aspectRatio: '377/340', top: -30, right: -60, transform: 'rotate(9deg)' }} />
        <Wm kind="mark" style={{ color: '#023344', opacity: 0.12, width: 120, aspectRatio: '377/197', bottom: 16, left: '42%', transform: 'rotate(-8deg)' }} />
        <div className="wrap row">
          <div>
            <h2>وقفت قدام سؤال؟ افتح شات</h2>
            <p>افتح شات باسم المحاضرة، وابعت صورة المسألة أو فويس أو اكتب وقفت فين. المدرس أو حد من التيم بيرد عليك، وتقدر ترجع للشات في أي وقت.</p>
            <Link className="btn dark" href="/ask">اسأل</Link>
          </div>
          <div className="chat" aria-label="مثال لمحادثة سؤال">
            <div className="msg me">مش فاهم ليه اخترنا سطح جاوس كرة هنا؟</div>
            <div className="msg tm"><div className="voice"><span className="pl">▶</span><span className="wv" /><span className="small">1:42</span></div></div>
            <div className="msg tm">علشان الشحنة نقطية والمجال متماثل في كل الاتجاهات، فالكرة بتخلي E ثابت على السطح.</div>
          </div>
        </div>
      </div>
    </>
  );
}
