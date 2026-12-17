// 양식 분석(docs/WORKFLOW.md W1): 엔진이 읽어 준 사실(FormFacts)만 보고 채울 곳·작성요령·규격을 찾는다. 문서를 바꾸지 않고, AI 도 부르지 않는다.
//
// 판단 규칙(특정 양식의 제목·문장·표 번호에 맞춘 규칙은 두지 않는다. 구조와 글 모양으로만 본다):
// - 작성요령: ※·☞ 로 시작하는 문단(괄호 안에서 ※ 로 시작하는 "(※ 해당되는 분야에 ■ 체크)"도). 그 바로 뒤에 같은 칸(또는 본문)에 이어지는 색 글씨 문단(*, - 로 시작하는 덧붙임 줄 등)은 같은 작성요령에 붙인다.
//   색 글씨이고 * 로 시작하는 문단도 작성요령이다. 파란 글씨라도 ※ 로 시작하면 예시가 아니라 작성요령이다.
//   안내 상자(한 칸짜리 표이고 첫 줄이 •·※·☞ 로 시작하며 글만 든 표)의 줄은 모두 작성요령이다. 첫 줄과 같은 표시로 시작하는 줄마다 새 작성요령이고 나머지는 덧붙임 줄이다.
//   작성요령 표("작성 요령·작성 방법·유의사항" 같은 짧은 제목 칸이 있고, 나머지 칸에는 글만 있으며 채울 빈 칸이 없는 표)의 글도 작성요령이다.
//   첫 줄과 같은 번호 갈래("1.")로 시작하는 줄마다 새 작성요령이다. 작성요령 표·안내 상자 안의 칸·줄은 채울 곳으로 잡지 않는다.
// - 예시 글: 표 칸에서는 글자의 절반 이상이 파랑 계열이거나, 예시 모양(OO, ○○, 00.00, 0000원, 20XX)이 글의 40% 이상인 문단,
//   또는 회색 글씨로 쓴 자리 안내(괄호로 감싼 글, "… 기재"로 끝나는 글, ○·● 같은 표시 하나. 표시 하나는 글머리가 아니다).
//   회색 보기 값: 흰 칸에서 글자의 절반 이상이 회색인 문단은 값의 모양과 무관하게 예시다. 다만 그 칸의 행 이름이나 열 이름(왼쪽·위쪽으로 가며 빈 칸·다른 회색 칸·
//   숫자뿐인 칸을 건너 처음 만나는 글 칸)이 회색이 아닌 짧은 글이어서 대비가 있을 때만이다. 문서 글씨가 모두 회색인 표는 이름도 회색이라 잡지 않고,
//   배경색 있는 칸과 숫자 이름("1")만 옆에 있는 칸(큰 사진 상자 위의 회색 "사진설명")은 이름 칸으로 남는다.
//   가린 글자가 글자의 4분의 1 이상인 칸 글("00구, 00구", "(00회관)", "0 0 비"), 띄워 쓴 동그라미("○ ○ ○")도 예시다.
//   본문과 쪽을 감싼 큰 칸에서는 파랑 계열이면서 기울임이거나 예시 모양이 든 문단만(본문의 파란 제목을 예시로 보지 않으려고). "이곳에 … 넣으세요" 같은 자리 표시 문구도 예시다.
//   여기에 더해 검정 이름·쌍점·글머리 뒤에 회색 값이 오는 줄("2. 교부신청액 : <회색>금4,000,000원", "○ <회색>…기여")과 그 바로 뒤에 이어지는 회색 줄,
//   가린 글자 묶음이 둘 이상이고 문장으로 끝나지 않는 줄("담당자 김○○ 사무국장 이△△"), 띄워 쓴 동그라미 줄,
//   제목 줄이나 다른 보기 줄 바로 뒤(또는 칸의 첫 줄)에서 글머리 뒤 "(예)"로 시작하는 줄. 검정으로 쓴 보통 예시 문장은 잡지 않는다.
// - 형식(format): 날짜 틀(YYYY. MM. DD, yy.mm~yy.mm)이 글의 40% 이상인 글, 띄워 둔 값 자리가 있는 글(공백 뒤 단위 "    %", "총    천원",
//   빈 괄호 "(   )", "(역할:    )", 쌍점 뒤 공백 "기관명:    (").  글자 사이를 벌려 쓴 이름("회     사     명")은 붙여서 본다(형식이 아니다).
//   표 칸에서는 단위·기호만 있는 흰 칸("%", "원", "@", "(우)". 첫 행은 머리글일 수 있어 뺀다)과, 쌍점으로 끝나는데 오른쪽 칸이 없고 아래도 채울 칸이 아닌 칸.
//   월·일 자리를 비우거나 0 으로 둔 날짜("2026.   00.   00.", "2026.    .    ."), 쌍점 뒤를 띄우고 빗금이 오는 자리("일시/장소 :      /"),
//   띄워 둔 자리 뒤 "(서명)"·"(인)"·"(인 또는 서명)"·"(직인)"으로 끝나는 서명 줄("단체명      대표      (서명)").
//   본문(과 쪽을 감싼 큰 칸)에서는 쌍점 뒤를 띄워 두고 끝나는 짧은 줄("가. 주관기관명: ").
//   쌍점 바로 뒤에서 끝나는 짧은 이름 줄("생년월일 :", "□ 사 업 명 :")은 바로 앞이나 뒤(빈 줄 건너)가 다른 이름 줄·쌍점이 든 형식 줄이거나,
//   바로 뒤가 같은 번호 갈래의 제목일 때만 형식 줄이다. 글·목록을 여는 쌍점 줄("신청 방법:" 다음 "- 온라인 접수", "다음과 같습니다:")은 아니다.
//   표 칸에서도 같게 보되, 오른쪽에 빈 칸이 있으면(그 칸의 이름) 칸에 이미 형식 줄이 있을 때만 본다.
// - 고르는 곳(check): 빈 대괄호("기초[  ] 응용[  ]"), 낱말 뒤 빈 괄호가 둘 이상("예(  ) 아니오(  )"), 낱말과 섞인 □ 가 둘 이상인 글.
//   줄마다 "낱말(   )"인 칸은 칸 전체로 보아 고르는 칸이다.
// - 쪽을 감싼 큰 칸: 한 열짜리 표에서 문단이 셋 이상이거나 안쪽 표가 든 칸. 그 안의 문단은 본문처럼 본다(제목·서술형 자리·형식 줄을 찾는다).
// - 서술형 자리(narrative): 본문이나 큰 칸 안에서 제목 줄(번호 "1.", "1)", "(1)", "가." 등으로 시작하는 짧은 줄, 제목 막대 표) 바로 아래
//   (사이에 작성요령·안내 상자만 있어도 된다)의 이어진 빈 문단을 한 곳으로 묶는다. 이름은 그 제목이다.
//   빈 문단 다음이 끝이거나, 같은 단계·윗단계 제목일 때만이다. 그 밖에 본문 글·표·아랫단계 제목이 오면 간격용 빈 줄로 보고 잡지 않는다.
//   바로 앞 줄이 보통 글이거나, 바로 앞 형제 제목부터 이 제목까지 빈 줄을 품은 제목도 채울 칸이 있는 표도 없으면(글로 채운 "가. 나. 다." 목록의 끝)
//   간격용 빈 줄로 본다. 목차(큰 칸 안이나 바로 앞에 "목차" 제목이 있는 칸, 끝에 탭·점선과 쪽 번호가 붙은 본문 줄)는 제목으로 보지 않는다.
//   "… 인정한다.", "… 작성함"처럼 문장으로 끝나는 줄은 제목이 아니다("개요"처럼 "요"로 끝나는 낱말은 제목일 수 있다).
//   단계는 번호 갈래가 문서에서 처음 나온 순서로 정한다(앞서 나온 갈래면 같은 단계나 윗단계, 처음 나온 갈래면 아랫단계).
// - 채울 곳 일곱 갈래:
//   example 예시 글이 든 칸(또는 본문 줄) · bullet 글머리 기호만 있는 줄(" ◦ ", "  - ") · format 형식만 있는 칸·줄 · check 고르는 칸·줄 · narrative 서술형 자리 ·
//   image 그림 자리(이름(괄호 속 덧말 제외)이나 칸 안 작성요령이 사진·이미지·그림을 말하고, 그림이 들어갈 만큼 넓은 빈 칸. 그림을 넣으라는 자리 표시 문구) · empty 이름이 붙은 빈 칸.
//   작성요령만 든 흰 칸("※ … 기재")도 empty 이고 그 작성요령과 잇는다. 이름은 왼쪽, 또는 표 너비 전체를 덮지 않는 칸이면 위쪽에서 찾고, 없으면 세지 않는다
//   (표 끝의 전체 너비 참고 줄). 안내 표·작성요령 표·한 칸짜리 표의 칸은 아니다.
// - 채울 곳으로 세지 않는 것: 항목 이름 칸(검정 글씨의 짧은 글, 배경색이 있는 칸), 글이 이미 든 칸, 그림·양식 개체가 이미 든 칸,
//   이름(행·열)을 찾지 못한 빈 칸(제목 막대 옆 빈 칸 등. 한 칸짜리 표는 예외), 목차·차례 표 전체(작성 뒤 지우고 내는 쪽),
//   자료 표(자료 값 칸이 빈 칸보다 많은 표. 예시 칸은 자료 값이 아니다)의 빈 칸(다만 넓고 높은 큰 상자는 센다),
//   배경색이 있는 빈 칸(다만 행 이름과 열 이름이 모두 있고, 같은 열에 흰 바탕의 채울 칸이 있으면 센다: 총계·소계 행),
//   아주 좁거나 낮은 빈 칸(간격용. 다만 행 이름과 열 이름이 모두 있고, 좁기만 하거나 낮기만 하며, 위의 열 머리글과 칸 경계가 같고,
//   같은 행에 같은 높이의 그런 칸이 셋 이상 늘어서고 색칠된 칸(이미 그린 막대)이 섞이지 않은 일정표 칸은 센다. 좁고 낮은 칸은 꾸밈 격자다).
// - 이름: 같은 행 왼쪽으로, 같은 열 위쪽으로 가며 채울 곳 후보와 간격용 칸을 건너뛰고 처음 만나는 이름 칸에서 시작해, 바로 이어 붙은 이름 칸을 모두 모은다
//   (여러 단 머리글). 행 이름들과 열 이름들을 바깥 단계부터 " · " 로 잇는다. 바깥 단계 이름의 끝 괄호 덧말은 떼고, 같은 말이나 다른 이름에 든 말은 겹치지 않게 뺀다.
//   첫 이름 칸 앞에 낀 짧은 글 칸("1단계", 연차 번호 "1")과 낱말이 든 형식 칸("1단계(yy~yy)")은 이름 칸에 닿으면 머리글의 한 단계로 넣는다
//   (형식 칸이 출발 칸과 같은 모양의 "이름 | 값" 짝이면 값이라 넣지 않는다). 이름 칸 사이의 짧은 글은 바깥 이름 칸이 그보다 넓게 덮을 때만 넣는다
//   ("주소 | 서울시 | 비고 | 빈 칸"의 "서울시"는 값이다). 위로 갈 때 더 넓은 윗칸은 양 끝이 아래 행의 칸 경계와 맞을 때만 묶음 머리글로 본다.
//   위로 가다 만난 "총계 | 5,500", "사업명 | 빈 칸"처럼 행에 하나뿐이며(묶음 이름은 빼고) 자기 오른쪽 칸을 가리키는 이름 칸은 열 머리글이 아니므로 건너뛰고,
//   건너뛴 칸이 넓으면 출발 칸의 열을 따라 올라간다. 행 이름이 있는 칸은 고르는 칸을 만나면 멈춘다.
//   가는 길에 칸 경계가 맞지 않거나(나뉜 칸이 여럿), 자료 값 칸이나 그 밖의 칸(예시 칸 포함)을 만나면 멈춘다. 작성요령은 이름에 넣지 않는다.
//   표 너비 전체를 덮는 칸(표 제목·단위 줄)은, 출발 칸도 표 너비를 다 덮고 바로 위에서 처음 만났으며 행 이름이 없을 때만 머리글이다.
//   쌍점이 든 형식 칸은 머리글이 아니다. 이름이 없고 윗행의 여러 짧은 글 칸이
//   이 칸의 너비를 꼭 맞게 나눠 덮으면 그 글을 이어 이름으로 쓴다(큰 사진 상자 위의 "1 | 사진설명"). 없으면 빈 글.
//   같은 표(표가 아니면 같은 큰 제목) 안에 이름이 같은 채울 곳이 둘 이상이면 same 에 몇 번째인지와 모두 몇 곳인지 적는다(되풀이 행은 행 번호가 있어 뺀다).
// - 큰 제목(section): 본문 문단, 한 행짜리 표(제목 막대)의 칸, 쪽을 감싼 큰 칸에 든 "1. …", "□ …", "Ⅱ. …" 모양의 짧은 글.
//   법령 서식 첫 줄("■ … [별지 제1호서식]")과 "1. 사업명: … 기재합니다"처럼 쌍점 뒤에 설명이 붙은 줄, 목차 줄은 제목이 아니다.
// - 작성요령과 채울 곳의 연결: 칸 안(칸 안에 놓인 안내 표 포함)의 작성요령, 서술형 자리와 그 제목 사이의 작성요령,
//   표 바로 뒤(사이에 빈 줄만)에 놓인 안내 상자는 그 표의 채울 곳, 그 밖에 본문이나 큰 칸·안내 상자에 있던 작성요령은 그 뒤의 채울 곳
//   (다음 제목 줄이나 다음 안내가 나올 때까지). 작성요령 표의 작성요령은 어디에도 잇지 않는다.
// - 되풀이 행: 이름 칸이 없고 칸 모양이 같은 행이 둘 이상 이어지면, 그 행의 칸에 표 번호와 행 번호를 붙인다.
import type { FormAnalysis, FormField, FormFieldKind, FormGuide, FormRule } from '@alldoc/shared';
import type { FormFacts, FormParagraph, FormTable, FormTableCell } from './facts';
import { boxMark } from './choices';
import { readRules, type RuleSource } from './rules';
import {
  BOX_START,
  cleanLabel,
  colorShare,
  GUIDE_CONTINUE,
  GUIDE_START,
  GUIDE_TITLE,
  IMAGE_WORDS,
  INSERT_WORDS,
  isBlue,
  colonName,
  bulletLead,
  isBulletOnly,
  isCheckText,
  isExampleLine,
  isGrayValueLine,
  isSignatureLine,
  isSentence,
  isSpacedCircles,
  masks,
  isColored,
  isFormatText,
  isFormMark,
  isGray,
  isGrayPlaceholder,
  isHeadingText,
  isPlaceholderPhrase,
  isUnitOnly,
  numberMarker,
  placeholderShare,
  squash,
  titleMarker,
} from './text';

type Role = 'empty' | 'host' | 'guide' | 'example' | 'bullet' | 'heading' | 'input' | 'text' | 'format' | 'check';

/** 간격·꾸밈용으로 보는 빈 칸의 크기(HWPUNIT, 1mm ≈ 283): 너비 약 9mm, 높이 약 4mm 미만. 글 두세 글자, 한 줄이 들어가지 않는 칸이다. */
const NARROW_CELL = 2500;
const LOW_CELL = 1200;
/** 그림을 넣을 수 있는 칸의 최소 너비(약 18mm). 이보다 좁은 칸은 이름에 "사진"이 있어도 그림 자리가 아니다(예/아니오 칸 등). */
const IMAGE_MIN_WIDTH = 5000;
/** 이보다 높은 칸(약 18mm)은 사진이나 긴 글을 넣을 큰 상자로 본다 */
const BIG_CELL_HEIGHT = 5000;
/** 일정표처럼 좁은 칸이 이만큼 이상 한 행에 늘어서면 간격용이 아니라 채울 칸이다. */
const SERIES_MIN = 3;
/** 한 열짜리 표의 칸에 문단이 이만큼 이상이면(또는 안쪽 표가 있으면) 쪽을 감싼 큰 칸으로 본다. */
const FRAME_MIN_PARAGRAPHS = 3;
/** 항목 이름으로 보는 글의 최대 길이 */
const MAX_LABEL = 60;
/** 머리글의 한 단계로 보는 형식 칸("1단계(yy~yy)")의 최대 길이. 이보다 길면 다른 이름의 값이다. */
const MAX_HEADER_FORMAT = 30;
/** 목차·차례 표를 알아보는 글(그 표의 첫 행 전체를 덮는 제목에 든다) */
const TOC_WORDS = /(목\s*차|차\s*례|contents)/iu;
/** 숫자·기호뿐인 글(표의 자료 값이지 항목 이름이 아니다) */
const NUMERIC = /^[\d\s.,:;%~\-+()/·]+$/u;
/** 목차 줄의 끝(탭이나 점선 뒤 쪽 번호) */
const TOC_ENTRY = /\S\t\s*\d*\s*$|(?:\.{3,}|…{2,}|·{3,}|‥{2,})\s*\d*\s*$/u;
/** 끝의 괄호 덧말("(해당 시 작성)") */
const TRAILING_NOTE = /\s*[(（][^()（）]*[)）]\s*$/u;

interface CellInfo {
  table: FormTable;
  cell: FormTableCell;
  paras: FormParagraph[];
  /** 채울 곳 후보의 갈래(아니면 null) */
  kind: FormFieldKind | null;
  /** 항목 이름 칸인가 */
  label: boolean;
  /** 자료 값이 든 칸인가(이름도 채울 곳도 아닌 글) */
  data: boolean;
  /** 아무것도 없는 좁거나 낮은 칸(간격·꾸밈용). 이름을 찾아갈 때 건너뛴다. */
  spacer: boolean;
  /** 이름이 될 만한 짧은 글이 든 칸(숫자뿐인 글·제목 제외). 여러 단 머리글을 이어 모을 때 쓴다. */
  short: boolean;
  /** 이 칸의 글(이름으로 쓸 때) */
  text: string;
  /** 작성요령만 든 칸(채울 곳 후보지만 이름이 있어야 센다) */
  guideOnly: boolean;
}

const isWhite = (fill: string | undefined): boolean => fill === undefined || fill === '#ffffff';
const isTiny = (c: FormTableCell): boolean => (c.width !== undefined && c.width < NARROW_CELL) || (c.height !== undefined && c.height < LOW_CELL);

/** 문단이 든 곳(같은 칸·같은 글상자·본문). 작성요령의 덧붙임 줄을 같은 곳에서만 잇는 데 쓴다. */
const containerOf = (p: FormParagraph): string =>
  p.cell ? `c${p.cell.table}:${p.cell.row}:${p.cell.col}` : p.area ? `a${p.area.kind}:${p.area.number ?? 0}:${p.area.of ?? ''}` : 'body';

/** 예시 글인가(채울 자리에 든 보기). flowing 은 본문이나 쪽을 감싼 큰 칸의 문단(본문과 같은 규칙으로 본다) */
function isExample(p: FormParagraph, flowing: boolean): boolean {
  if (isPlaceholderPhrase(p.text)) return true;
  const blue = colorShare(p, (r) => isBlue(r.color));
  if (flowing) {
    const italic = colorShare(p, (r) => r.italic);
    return blue >= 0.5 && (italic >= 0.5 || placeholderShare(p.text) > 0);
  }
  if (p.place === 'cell' && colorShare(p, (r) => isGray(r.color)) >= 0.5 && isGrayPlaceholder(p.text)) return true;
  return blue >= 0.5 || placeholderShare(p.text) >= 0.4;
}

/**
 * 검정으로 적은 보기 가운데 모양이 분명한 것: 띄워 쓴 동그라미("○ ○ ○"),
 * 본문 줄에서는 가린 글자 묶음이 둘 이상인 줄("담당자 김○○ 사무국장 이△△". 문장으로 끝나는 줄은 안내문이라 뺀다),
 * 표 칸에서는 가린 글자가 글자의 4분의 1 이상인 글("00구, 00구", "(00회관)", "0 0 비"). 보통 예시 문장은 잡지 않는다(잘못 잡을 위험이 크다).
 */
function isBlackExample(p: FormParagraph, flowing: boolean): boolean {
  const t = p.text;
  if (isSpacedCircles(t)) return true;
  const m = masks(t);
  return flowing ? m.count >= 2 && !isSentence(t) : m.share >= 0.25;
}

/** 누름틀 수를 뺀 개체 수(누름틀은 채울 자리라서 "이미 든 개체"로 세지 않는다) */
const otherObjects = (p: FormParagraph): number => Math.max(0, p.objects - (p.inputs?.length ?? 0));

/** 그림을 넣으라는 글인가 */
const asksImage = (s: string): boolean => IMAGE_WORDS.test(s) && INSERT_WORDS.test(s);

/** 큰 제목인가. 끝의 괄호 덧말("(해당 시 작성하며, …)")은 빼고 본다. 법령 서식 표시와 "1. 사업명: … 기재합니다"처럼 쌍점 뒤에 설명이 붙은 줄은 제목이 아니다. */
const isHeading = (t: string): boolean => {
  const core = squash(t).replace(TRAILING_NOTE, '');
  return isHeadingText(core) && !isFormMark(t) && !/[:：]\s*\S/u.test(core);
};

/** "검정 이름·글머리 + 회색 값" 줄에서 회색 값이 시작하는 곳(자바스크립트 문자열 위치). 그런 줄이 아니면 null */
function grayValueStart(p: FormParagraph): number | null {
  if (!isGrayValueLine(p)) return null;
  const run = p.runs.find((r) => isGray(r.color) && p.text.slice(r.start, r.end).trim() !== '');
  return run ? run.start : null;
}

/** 아무것도 없는 빈 줄 */
const isBlankLine = (p: FormParagraph): boolean =>
  p.text.trim() === '' && p.tables.length === 0 && p.pictures === 0 && otherObjects(p) === 0 && (p.inputs?.length ?? 0) === 0;

/** 이름 조각들을 잇는다. 같은 말이나 다른 조각에 든 말은 뺀다. */
function joinLabels(parts: string[]): string {
  const list = parts.filter((s) => s !== '');
  const kept = list.filter((s, i) => list.indexOf(s) === i && !list.some((o) => o !== s && o.includes(s)));
  return kept.join(' · ');
}

/** 같은 행 왼쪽·같은 열 위쪽으로 한 칸. 칸 경계가 맞지 않으면(나뉜 칸이 여럿) null */
function step(t: FormTable, c: FormTableCell, dir: 'left' | 'up'): FormTableCell | null {
  if (dir === 'left') {
    const col = c.col - 1;
    if (col < 0) return null;
    const xs = t.cells.filter((x) => x.col <= col && col < x.col + x.colSpan && x.row < c.row + c.rowSpan && c.row < x.row + x.rowSpan);
    const x = xs[0];
    return xs.length === 1 && x !== undefined && x.row <= c.row && x.row + x.rowSpan >= c.row + c.rowSpan ? x : null;
  }
  const row = c.row - 1;
  if (row < 0) return null;
  const xs = t.cells.filter((x) => x.row <= row && row < x.row + x.rowSpan && x.col < c.col + c.colSpan && c.col < x.col + x.colSpan);
  const x = xs[0];
  if (!(xs.length === 1 && x !== undefined && x.col <= c.col && x.col + x.colSpan >= c.col + c.colSpan)) return null;
  // 더 넓은 윗칸은 묶음 머리글일 때만 이름으로 본다: 그 양 끝이 아래 행의 칸 경계와 맞아야 한다
  if (x.colSpan > c.colSpan) {
    const below = t.cells.filter((y) => y.row <= c.row && c.row < y.row + y.rowSpan);
    if (!below.some((y) => y.col === x.col) || !below.some((y) => y.col + y.colSpan === x.col + x.colSpan)) return null;
  }
  return x;
}

export function analyzeForm(facts: FormFacts): FormAnalysis {
  const paras = facts.paragraphs;
  const byIndex = new Map<number, FormParagraph>(paras.map((p) => [p.index, p]));
  const tables = new Map<number, FormTable>(facts.tables.map((t) => [t.number, t]));
  const parasOf = (list: number[]): FormParagraph[] => list.flatMap((i) => (byIndex.has(i) ? [byIndex.get(i) as FormParagraph] : []));

  // 문단 → 그 문단이 바로 든 표 칸
  const cellOfPara = new Map<number, { table: FormTable; cell: FormTableCell }>();
  for (const t of facts.tables) for (const c of t.cells) for (const i of c.paragraphs) cellOfPara.set(i, { table: t, cell: c });
  const singleRow = (p: FormParagraph): boolean => cellOfPara.get(p.index)?.table.rows === 1;
  /** 쪽을 감싼 큰 칸의 모양(한 열짜리 표, 문단이 여럿이거나 안쪽 표가 있음). 안내 표인지는 뒤에서 뺀다. */
  const frameShape = (t: FormTable, c: FormTableCell): boolean =>
    t.cols === 1 && (c.paragraphs.length >= FRAME_MIN_PARAGRAPHS || parasOf(c.paragraphs).some((p) => p.tables.length > 0));
  const inFrameShape = (p: FormParagraph): boolean => {
    const at = cellOfPara.get(p.index);
    return at !== undefined && frameShape(at.table, at.cell);
  };

  // ①-0 회색 보기 값이 든 칸: 흰 칸이고 글자의 절반 이상이 회색이며, 행이나 열 이름이 회색이 아닌 글이어서 대비가 있는 칸.
  //      문서 글씨가 모두 회색인 표는 이름도 회색이라 대비가 없어 잡지 않는다. 숫자뿐인 이름("1")은 대비로 보지 않는다(사진 상자 위의 "1 | 사진설명").
  const letters = (p: FormParagraph): number => p.text.replace(/\s/gu, '').length;
  const grayShareOf = (c: FormTableCell): number => {
    const ps = parasOf(c.paragraphs).filter((p) => p.text.trim() !== '');
    const all = ps.reduce((n, p) => n + letters(p), 0);
    return all === 0 ? 0 : ps.reduce((n, p) => n + colorShare(p, (x) => isGray(x.color)) * letters(p), 0) / all;
  };
  const contrastName = (t: FormTable, c: FormTableCell, dir: 'left' | 'up'): boolean => {
    for (let x = step(t, c, dir); x !== null; x = step(t, x, dir)) {
      const ps = parasOf(x.paragraphs);
      if (ps.some((p) => p.tables.length > 0)) return false;
      const text = squash(ps.map((p) => p.text).join(' '));
      if (text === '' || grayShareOf(x) >= 0.5 || NUMERIC.test(text)) continue; // 빈 칸·다른 회색 값·숫자는 건너뛴다
      return text.length <= MAX_LABEL && /[가-힣A-Za-z]/u.test(text);
    }
    return false;
  };
  const grayCells = new Set<FormTableCell>();
  for (const t of facts.tables)
    for (const c of t.cells) if (isWhite(c.fill) && grayShareOf(c) >= 0.5 && (contrastName(t, c, 'left') || contrastName(t, c, 'up'))) grayCells.add(c);

  // ① 문단의 역할(작성요령의 덧붙임 줄은 ②에서)
  const role = new Map<number, Role>();
  /** 같은 곳(본문·칸)의 바로 앞 문단이 회색 값 줄의 보기였는가(이어지는 회색 줄도 보기다) */
  const lastIn = new Map<string, { grayExample: boolean }>();
  for (const p of paras) {
    const t = p.text.trim();
    const inputs = p.inputs ?? [];
    const at = cellOfPara.get(p.index);
    const flowingLine = p.place === 'body' || inFrameShape(p);
    const gray = colorShare(p, (x) => isGray(x.color));
    const before = lastIn.get(containerOf(p));
    let grayExample = false;
    let r: Role;
    if (p.place === 'area' && p.area?.kind !== 'textbox') r = t === '' ? 'empty' : GUIDE_START.test(t) ? 'guide' : 'text';
    else if (inputs.some((x) => x.value === '')) r = 'input';
    else if (inputs.some((x) => x.value !== '' && x.value === x.guide)) r = 'example'; // 안내 문구가 값으로 남아 있는 누름틀
    else if (t === '') r = p.pictures + otherObjects(p) + p.tables.length > 0 ? 'host' : 'empty';
    else if (GUIDE_START.test(t)) r = 'guide';
    else if (isCheckText(t)) r = 'check';
    else if (isFormatText(p.text) || (at !== undefined && at.cell.row > 0 && isWhite(at.cell.fill) && isUnitOnly(t))) r = 'format';
    else if (flowingLine && /[:：]\s+$/u.test(p.text) && squash(t).length <= 40) r = 'format';
    else if (isBlackExample(p, flowingLine)) r = 'example';
    else if (flowingLine && (isGrayValueLine(p) || (before?.grayExample === true && gray >= 0.9))) {
      r = 'example';
      grayExample = true;
    } else if (isSignatureLine(p.text)) r = 'format';
    else if (p.place === 'cell' && gray >= 0.5 && isGrayPlaceholder(t)) r = 'example'; // 회색 표시 예("○")는 글머리가 아니다
    else if (!flowingLine && at !== undefined && grayCells.has(at.cell) && gray >= 0.5) r = 'example';
    else if (isBulletOnly(t)) r = 'bullet';
    else if (isExample(p, flowingLine)) r = 'example';
    else if ((p.place === 'body' || singleRow(p) || inFrameShape(p)) && isHeading(t) && colorShare(p, (x) => isBlue(x.color)) < 0.5) r = 'heading';
    else r = 'text';
    role.set(p.index, r);
    lastIn.set(containerOf(p), { grayExample });
  }
  const roleOf = (p: FormParagraph): Role => role.get(p.index) as Role;

  // ①-1 글머리 뒤 "(예)"로 시작하는 줄(" ㅇ (예) ‘주민등록번호’ 기재란 삭제")은 보기다. 다만 바로 앞(빈 줄 건너)이 제목 줄이거나 다른 보기 줄이거나
  //      칸의 첫 줄일 때만이다. 설명 글·주석 뒤에 붙은 "(예) …"는 그 설명의 예라서 채울 곳이 아니다.
  const byContainer = new Map<string, FormParagraph[]>();
  for (const p of paras) if (p.place !== 'area' || p.area?.kind === 'textbox') byContainer.set(containerOf(p), [...(byContainer.get(containerOf(p)) ?? []), p]);
  for (const list of byContainer.values()) {
    let prev: FormParagraph | undefined;
    for (const p of list) {
      if (isBlankLine(p)) continue;
      const r = roleOf(p);
      if ((r === 'text' || r === 'bullet') && isExampleLine(p.text)) {
        const ok = prev === undefined ? p.place === 'cell' || cellOfPara.has(p.index) : roleOf(prev) === 'example' || roleOf(prev) === 'heading' || (roleOf(prev) === 'text' && titleMarker(prev.text) !== null);
        if (ok) role.set(p.index, 'example');
      }
      prev = p;
    }
  }

  // ①-2 쌍점 바로 뒤에서 끝나는 짧은 이름 줄("생년월일 :", "□ 사 업 명 :")은 앞뒤 줄을 보고 형식 줄로 정한다.
  //      바로 앞이나 뒤(빈 줄 건너)가 다른 이름 줄·쌍점이 든 형식 줄이거나, 바로 뒤가 같은 번호 갈래의 제목(그 아래 적을 글이 없다)일 때만이다.
  //      글·목록을 여는 쌍점 줄("신청 방법:" 다음 "- 온라인 접수")은 뒤에 그 글이 오므로 잡지 않는다.
  //      표 칸에서는 오른쪽에 빈 칸이 있으면 그 칸의 이름이라서 보지 않는다(칸에 이미 형식 줄이 있으면 본다).
  const colonSlot = (q: FormParagraph): boolean => (roleOf(q) === 'format' && /[:：]/u.test(q.text)) || ((roleOf(q) === 'text' || roleOf(q) === 'heading') && colonName(q.text) !== null);
  for (const list of byContainer.values()) {
    const at = list[0] ? cellOfPara.get((list[0] as FormParagraph).index) : undefined;
    if (at && !frameShape(at.table, at.cell)) {
      const right = at.table.cells.find((x) => x.row === at.cell.row && x.col === at.cell.col + at.cell.colSpan);
      if (right && !list.some((q) => roleOf(q) === 'format') && parasOf(right.paragraphs).every((q) => q.text.trim() === '' && q.tables.length === 0)) continue;
    }
    const found: FormParagraph[] = [];
    list.forEach((p, i) => {
      const r = roleOf(p);
      if ((r !== 'text' && r !== 'heading') || colonName(p.text) === null) return;
      const near = (dir: 1 | -1): FormParagraph | undefined => {
        for (let k = i + dir; k >= 0 && k < list.length; k += dir) if (!isBlankLine(list[k] as FormParagraph)) return list[k];
        return undefined;
      };
      const prev = near(-1);
      const next = near(1);
      const mark = titleMarker(p.text);
      if ((prev && colonSlot(prev)) || (next && colonSlot(next)) || (next && mark !== null && titleMarker(next.text) === mark)) found.push(p);
    });
    for (const p of found) role.set(p.index, 'format');
  }

  // ①-3 안내 상자와 작성요령 표: 그 안의 줄은 작성요령이다. boxLine 은 "새 작성요령을 여는 줄인가"
  const boxLine = new Map<number, boolean>();
  const guideTables = new Set<number>();
  const TEXTUAL: Role[] = ['text', 'guide', 'bullet', 'heading', 'empty'];
  for (const t of facts.tables) {
    const own = t.cells.flatMap((c) => parasOf(c.paragraphs));
    const filled = own.filter((p) => p.text.trim() !== '');
    const first = filled[0];
    if (
      t.rows === 1 &&
      t.cols === 1 &&
      first !== undefined &&
      BOX_START.test(first.text) &&
      own.every((p) => TEXTUAL.includes(roleOf(p)) && p.pictures === 0 && otherObjects(p) === 0 && p.tables.length === 0)
    ) {
      guideTables.add(t.number);
      const mark = (/^\s*(\S)/u.exec(first.text) as RegExpExecArray)[1] as string;
      for (const p of filled) {
        boxLine.set(p.index, p.text.trim().startsWith(mark) || GUIDE_START.test(p.text));
        role.set(p.index, 'guide');
      }
      continue;
    }
    const textOf = (c: FormTableCell): string => squash(parasOf(c.paragraphs).map((p) => p.text).join(' '));
    const title = t.cells.find((c) => {
      const s = textOf(c);
      return s.length > 0 && s.length <= MAX_LABEL && GUIDE_TITLE.test(s);
    });
    if (!title) continue;
    const others = t.cells.filter((c) => c !== title);
    const lines = others.flatMap((c) => parasOf(c.paragraphs)).filter((p) => p.text.trim() !== '');
    const fits = others.every((c) => {
      const ps = parasOf(c.paragraphs);
      if (ps.some((p) => p.pictures > 0 || otherObjects(p) > 0)) return false;
      if (ps.every((p) => p.text.trim() === '')) return isTiny(c) || !isWhite(c.fill) || ps.some((p) => p.tables.length > 0);
      return ps.every((p) => TEXTUAL.includes(roleOf(p)) || ['host', 'format', 'check'].includes(roleOf(p)));
    });
    if (!fits || !lines.some((p) => roleOf(p) === 'text' || roleOf(p) === 'heading')) continue;
    guideTables.add(t.number);
    const mark = numberMarker((lines[0] as FormParagraph).text);
    for (const p of lines) {
      boxLine.set(p.index, mark === null || numberMarker(p.text) === mark || GUIDE_START.test(p.text));
      role.set(p.index, 'guide');
    }
    for (const p of parasOf(title.paragraphs)) if (p.text.trim() !== '') role.set(p.index, 'text');
  }

  // ② 작성요령 묶기: ※ 로 시작하는 문단마다 새 작성요령. 같은 곳에서 바로 뒤에 이어지는 색 글씨 문단은 덧붙인다.
  //    안내 상자·작성요령 표의 줄은 ①-2 에서 정한 대로 묶는다. 누름틀의 안내 문구(비어 있을 때 보이는 글)도 그 칸의 작성요령으로 둔다.
  const guideOf = new Map<number, number[]>(); // 문단 → 작성요령 순번들
  const guideTexts: Array<{ paragraphs: number[]; lines: string[] }> = [];
  const addGuide = (index: number, line: string): number => {
    const g = guideTexts.push({ paragraphs: [index], lines: [line] }) - 1;
    guideOf.set(index, [...(guideOf.get(index) ?? []), g]);
    return g;
  };
  const extendGuide = (g: number, p: FormParagraph): void => {
    const entry = guideTexts[g] as { paragraphs: number[]; lines: string[] };
    entry.paragraphs.push(p.index);
    entry.lines.push(p.text.trim());
    guideOf.set(p.index, [g]);
  };
  let prev = null as { container: string; guide: number | null } | null;
  for (const p of paras) {
    const r = roleOf(p);
    for (const x of p.inputs ?? []) if (x.guide.trim() !== '' && (r === 'input' || r === 'example')) addGuide(p.index, x.guide.trim());
    if (r === 'empty' || r === 'host' || r === 'input') continue;
    const container = containerOf(p);
    const colored = colorShare(p, (x) => isColored(x.color)) >= 0.5;
    const last: { container: string; guide: number | null } | null = prev;
    let g: number | null = null;
    if (boxLine.has(p.index)) {
      if (boxLine.get(p.index) || last === null || last.guide === null) g = addGuide(p.index, p.text.trim());
      else {
        g = last.guide;
        extendGuide(g, p);
      }
    } else if (r === 'guide') {
      g = addGuide(p.index, p.text.trim());
    } else if (colored && last !== null && last.container === container && last.guide !== null && (r === 'text' || r === 'bullet' || r === 'example') && GUIDE_CONTINUE.test(p.text)) {
      g = last.guide;
      extendGuide(g, p);
      role.set(p.index, 'guide');
    } else if (colored && r === 'text' && /^\s*[*＊]/u.test(p.text)) {
      g = addGuide(p.index, p.text.trim());
      role.set(p.index, 'guide');
    }
    prev = { container, guide: g };
  }

  // ③ 표: 지우고 낼 표(목차·차례), 안내만 든 표
  const excluded = new Set<number>();
  const allParasOf = (t: FormTable): FormParagraph[] =>
    t.cells.flatMap((c) => parasOf(c.paragraphs).flatMap((p) => [p, ...p.tables.flatMap((n) => (tables.has(n) ? allParasOf(tables.get(n) as FormTable) : []))]));
  for (const t of facts.tables) {
    // 첫 행 전체를 덮는 제목에 "목차"가 있을 때만. 항목 이름에 든 "논문 목차" 같은 칸 때문에 표 전체를 빼지 않는다.
    const title = t.cells.find((c) => c.row === 0 && c.col === 0 && c.colSpan >= t.cols);
    const own = title ? squash(parasOf(title.paragraphs).map((p) => p.text).join(' ')) : '';
    if (own.length > 0 && own.length <= 50 && TOC_WORDS.test(own)) excluded.add(t.number);
    const all = allParasOf(t);
    if (all.some((p) => roleOf(p) === 'guide') && all.every((p) => ['guide', 'empty', 'host'].includes(roleOf(p)) && p.pictures === 0 && otherObjects(p) === 0)) guideTables.add(t.number);
  }
  // 지우고 낼 표 안의 표도 뺀다(바깥 표가 번호가 앞선다).
  for (const t of facts.tables) {
    const outer = cellOfPara.get(t.paragraph);
    if (outer && excluded.has(outer.table.number)) excluded.add(t.number);
  }
  const inGuideTable = (p: FormParagraph): boolean => {
    const at = cellOfPara.get(p.index);
    return at !== undefined && guideTables.has(at.table.number);
  };
  const inExcludedTable = (p: FormParagraph): boolean => {
    const at = cellOfPara.get(p.index);
    return at !== undefined && excluded.has(at.table.number);
  };

  // ④ 칸의 쓰임: 채울 곳 후보, 항목 이름, 자료 값
  const cellInfo = new Map<FormTableCell, CellInfo>();
  const infoOf = (c: FormTableCell): CellInfo => cellInfo.get(c) as CellInfo;
  const isBlankCell = (ps: FormParagraph[]): boolean => ps.length > 0 && ps.every(isBlankLine);
  for (const t of facts.tables) {
    for (const c of t.cells) {
      const ps = parasOf(c.paragraphs);
      const has = (r: Role): boolean => ps.some((p) => roleOf(p) === r);
      const texts = ps.filter((p) => roleOf(p) === 'text' || roleOf(p) === 'heading');
      const nestedContent = ps.some((p) => p.tables.some((n) => !guideTables.has(n)));
      const pictures = ps.reduce((n, p) => n + p.pictures, 0);
      const objects = ps.reduce((n, p) => n + otherObjects(p), 0);
      const tiny = isTiny(c);
      let kind: FormFieldKind | null = null;
      let guideOnly = false;
      if (!excluded.has(t.number) && !guideTables.has(t.number)) {
        // 검정 글(자료·설명)과 섞인 색 글씨는 강조일 뿐 예시로 보지 않는다(글이 이미 든 칸이다). 누름틀은 그래도 채울 곳이다.
        if (has('input')) kind = has('example') ? 'example' : 'empty';
        else if (has('example') && texts.length === 0) kind = 'example';
        else if ((has('check') || has('format')) && texts.length === 0 && !nestedContent)
          kind = has('check') || isCheckText(ps.map((p) => p.text).join(' ')) ? 'check' : 'format'; // 줄마다 "낱말(   )"이면 칸 전체로는 고르는 칸이다
        else if (texts.length === 0 && !nestedContent && pictures === 0 && objects === 0 && isWhite(c.fill) && !tiny) {
          if (has('bullet')) kind = 'bullet';
          else if (has('empty') || has('host')) kind = 'empty';
          else if (has('guide') && !(t.rows === 1 && t.cols === 1)) {
            // 작성요령만 든 흰 칸("※ … 기재"): 이름이 있으면 그 작성요령대로 적을 빈 칸이다(⑦에서 이름을 본다).
            kind = 'empty';
            guideOnly = true;
          }
        }
      }
      const spacer = tiny && ps.every((p) => p.text.trim() === '' && p.tables.length === 0) && pictures === 0 && objects === 0;
      cellInfo.set(c, { table: t, cell: c, paras: ps, kind, label: false, data: false, spacer, short: false, text: texts.map((p) => p.text).join(' '), guideOnly });
    }
  }
  const rightOf = (t: FormTable, c: FormTableCell): FormTableCell | undefined => t.cells.find((x) => x.row === c.row && x.col === c.col + c.colSpan);
  const belowOf = (t: FormTable, c: FormTableCell): FormTableCell | undefined => t.cells.find((x) => x.col === c.col && x.row === c.row + c.rowSpan);
  // 항목 이름 칸: 짧은 글(숫자뿐인 글·제목 제외)이 든 칸 중 배경색이 있거나, 첫 행·첫 열이거나, ":" 로 끝나거나, 바로 오른쪽·바로 아래 칸이 채울 곳 후보인 칸.
  // 그 밖의 글 칸은 자료 값이다. ":" 로 끝나는데 오른쪽 칸이 없고 아래도 채울 곳이 아니면 쌍점 뒤에 적는 형식 칸이다.
  const markLabels = (): void => {
    for (const info of cellInfo.values()) {
      const { table: t, cell: c } = info;
      const plain = squash(info.text);
      info.label = false;
      info.data = false;
      info.short = false;
      if (plain === '' || info.kind !== null) continue;
      const heading = info.paras.some((p) => roleOf(p) === 'heading');
      const nested = info.paras.some((p) => p.tables.some((n) => !guideTables.has(n)));
      const right = rightOf(t, c);
      const below = belowOf(t, c);
      const candidateNext = [right, below].some((x) => x !== undefined && infoOf(x).kind !== null);
      const labelLike = !heading && !nested && plain.length <= MAX_LABEL && !NUMERIC.test(plain);
      info.short = labelLike;
      const colon = /[:：]$/u.test(plain);
      if (labelLike && colon && right === undefined && !candidateNext && isWhite(c.fill) && !excluded.has(t.number) && !guideTables.has(t.number) && info.paras.filter((p) => p.text.trim() !== '').length === 1) {
        info.kind = 'format';
        info.paras.forEach((p) => p.text.trim() !== '' && role.set(p.index, 'format'));
        continue;
      }
      if (labelLike && (!isWhite(c.fill) || c.row === 0 || c.col === 0 || colon || candidateNext)) info.label = true;
      else if (!heading) info.data = true;
    }
  };
  markLabels();

  // ⑤ 이름(행 이름·열 이름): 같은 행 왼쪽·같은 열 위쪽으로 한 칸씩 간다(step). 칸 경계가 맞지 않으면 멈춘다.
  /**
   * 한 방향의 이름들(바깥 단계부터). 채울 곳 후보·간격용 칸은 건너뛰고, 처음 이름 칸부터 바로 이어진 이름 칸을 모은다.
   * 이름 칸 사이나 앞에 낀 짧은 글 칸("1단계", 연차 번호 "1")과 낱말이 든 형식 칸("기타(   )", "1단계(yy~yy)")은 머리글의 한 단계로 본다.
   * 이런 칸만 있고 이름 칸이 없으면, 둘 이상 이어졌거나 낱말이 든 형식 칸일 때만 이름으로 쓴다.
   * 행 이름이 이미 있으면(rowNamed) 위로 갈 때 그 행의 하나뿐인 이름 칸(바로 오른쪽이 채울 칸)에서 멈춘다: 그 이름은 자기 행의 값을 가리키지 열 머리글이 아니다.
   * 위로 갈 때 표 너비 전체를 덮는 칸(표 제목·단위 줄)은 바로 위에서 처음 만난 칸이 아니면 머리글로 보지 않는다.
   * 위로 가다 만난 "총계 | 5,500" 같은 행의 이름(바로 오른쪽이 채울 칸이고, 같은 행의 다른 이름은 출발 칸도 함께 덮는 묶음 이름뿐)은 열 머리글이 아니므로 건너뛴다(skipRowNames).
   * 건너뛴 칸이 출발 칸보다 넓으면 출발 칸의 열을 따라 계속 올라간다(소계 행의 합쳐진 칸 너머에 있는 열 머리글).
   */
  const walk = (t: FormTable, c: FormTableCell, dir: 'left' | 'up', rowNamed = false, skipRowNames = true): string[] => {
    const out: string[] = [];
    const tentative: string[] = [];
    let wordy = false;
    let skipped = false;
    const mid: Array<{ text: string; span: number }> = [];
    const spanOf = (x: FormTableCell): number => (dir === 'left' ? x.rowSpan : x.colSpan);
    let widened = false;
    let passedRowName = false;
    /** 다음 걸음을 뗄 자리. 넓은 칸을 건너뛰었으면 그 행에서 출발 칸의 열만 잡는다 */
    let from: FormTableCell = c;
    const skip = (x: FormTableCell): void => {
      skipped = true;
      if (dir !== 'up' || x.colSpan <= c.colSpan) return;
      from = { ...x, col: c.col, colSpan: c.colSpan };
      widened = true;
    };
    for (let x = step(t, from, dir); x !== null; x = step(t, from, dir)) {
      from = x;
      const info = infoOf(x);
      const started = out.length > 0 || tentative.length > 0;
      // 표 너비 전체를 덮는 칸(표 제목·단위 줄)은 표 너비를 다 덮는 칸 바로 위에서 처음 만난 칸일 때만 머리글로 본다.
      // 행 이름이 이미 있거나 이 칸이 표 너비의 일부만 덮으면 표 제목이다.
      if (dir === 'up' && t.cols > 1 && x.colSpan >= t.cols && (started || skipped || rowNamed || c.colSpan < t.cols)) break;
      const text = cleanLabel(info.kind === 'format' ? info.paras.map((p) => p.text).join(' ') : info.text);
      // 낱말이 든 형식 칸은 머리글의 한 단계일 수 있다. 다만 이 칸과 출발 칸이 같은 모양의 "이름 | 값" 짝이면
      // (옆의 이름 칸이 같은 열·너비, 왼쪽으로 걸을 때는 같은 행·높이) 이 칸은 다른 이름의 값이다.
      const across = dir === 'up' ? 'left' : 'up';
      const side = step(t, x, across);
      const mine = step(t, c, across);
      const pair = !!side && !!mine && infoOf(side).label && infoOf(mine).label && (dir === 'up' ? side.col === mine.col && side.colSpan === mine.colSpan : side.row === mine.row && side.rowSpan === mine.rowSpan);
      // 머리글 행(열)이면 이름 칸이 옆 이름 말고도 더 있다
      const band = (y: FormTableCell): boolean => (dir === 'up' ? y.row < x.row + x.rowSpan && x.row < y.row + y.rowSpan : y.col < x.col + x.colSpan && x.col < y.col + y.colSpan);
      const headerBand = t.cells.some((y) => y !== side && y !== x && band(y) && infoOf(y).label);
      // 쌍점이 든 형식 칸("일시/장소 :      /")은 값을 적는 자리이지 머리글이 아니다.
      const headerFormat = info.kind === 'format' && text.length <= MAX_HEADER_FORMAT && !/[:：]/u.test(text) && (!pair || headerBand) && /[가-힣A-Za-z]{2,}/u.test(text.replace(/(?<![A-Za-z])(?:YYYY|YY|yyyy|yy|MM|mm|DD|dd)(?![A-Za-z])/gu, ''));
      const inner = info.short || (info.data && /^\d{1,2}$/u.test(squash(info.text))) || headerFormat;
      if (info.label) {
        const next = rightOf(t, x);
        if (dir === 'up' && out.length === 0 && next !== undefined && infoOf(next).kind !== null) {
          const others = t.cells.filter((y) => y !== x && band(y) && infoOf(y).label);
          const group = (y: FormTableCell): boolean => y.col + y.colSpan <= x.col && y.row <= c.row && c.row < y.row + y.rowSpan;
          if (others.every(group)) {
            if (skipRowNames) {
              passedRowName = true;
              tentative.length = 0;
              skip(x);
              continue;
            }
            if (rowNamed) break;
          } else if (widened || passedRowName) break; // 이름과 값이 번갈아 놓인 행이다. 건너뛰어 온 칸의 머리글이 아니다.
        }
        // 이름 칸 사이에 낀 짧은 글은, 바깥 이름 칸이 그 글보다 넓게(여러 행·열을) 덮을 때만 머리글의 한 단계다.
        // 같은 너비면 바깥 이름의 값이다("주소 | 서울시 | 비고 | 빈 칸"의 "서울시").
        if (mid.length > 0 && mid.some((m) => spanOf(x) <= m.span)) {
          mid.length = 0;
          break;
        }
        out.push(...tentative.splice(0), ...mid.splice(0).map((m) => m.text), text);
      } else if (!started && !headerFormat && (info.kind !== null || info.spacer)) {
        // 고르는 칸 위의 이름은 그 고르는 칸의 이름이다. 아래의 다른 칸에 붙이지 않는다.
        if (rowNamed && info.kind === 'check' && infoOf(c).kind !== 'check') break;
        skip(x);
      } else if (inner) {
        if (out.length > 0) mid.push({ text, span: spanOf(x) });
        else {
          tentative.push(text);
          wordy ||= headerFormat;
        }
      } else break;
    }
    out.push(...mid.map((m) => m.text));
    // 행 이름을 건너뛰고도 열 머리글을 찾지 못했으면 건너뛰지 않고 다시 본다("사업명 | 빈 칸" 아래의 이름 없는 칸).
    if (out.length === 0 && passedRowName) return walk(t, c, dir, rowNamed, false);
    if (out.length === 0 && (tentative.length >= 2 || wordy) && tentative.some((s) => !NUMERIC.test(s))) out.push(...tentative);
    return out.reverse();
  };
  const labelOf = (t: FormTable, c: FormTableCell): string => {
    const shorten = (list: string[]): string[] => list.map((s, i) => (i < list.length - 1 ? s.replace(TRAILING_NOTE, '').trim() || s : s));
    const left = walk(t, c, 'left');
    const own = joinLabels([...shorten(left), ...shorten(walk(t, c, 'up', left.length > 0))]);
    return own || captionAbove(t, c);
  };
  /** 윗행의 여러 칸이 이 칸의 너비를 꼭 맞게 나눠 덮고 모두 짧은 글이면(큰 상자 위의 "1 | 사진설명" 같은 머리 줄) 그 글을 이어 이름으로 쓴다 */
  const captionAbove = (t: FormTable, c: FormTableCell): string => {
    const above = t.cells.filter((x) => x.row + x.rowSpan === c.row && x.col >= c.col && x.col + x.colSpan <= c.col + c.colSpan).sort((a, b) => a.col - b.col);
    if (above.length < 2 || above.reduce((n, x) => n + x.colSpan, 0) !== c.colSpan) return '';
    const parts = above.map(infoOf);
    if (!parts.every((i) => i.kind === null && (i.label || i.short || NUMERIC.test(squash(i.text))) && i.text.trim() !== '')) return '';
    const text = cleanLabel(parts.map((i) => i.text).join(' '));
    return text.length <= MAX_LABEL ? text : '';
  };

  /** 이 방향으로 채울 곳 후보·간격용 칸을 건너뛰어 처음 만나는 칸이 이름 칸이거나 이름처럼 짧은 글 칸인가 */
  const named = (t: FormTable, c: FormTableCell, dir: 'left' | 'up'): boolean => {
    for (let x = step(t, c, dir); x !== null; x = step(t, x, dir)) {
      const info = infoOf(x);
      if (info.label || info.short) return true;
      if (info.kind === null && !info.spacer && !isBlankCell(info.paras)) return false;
    }
    return false;
  };
  // ⑤-2 간격용으로 보던 빈 칸 가운데 채울 칸: 행·열 이름이 모두 있고, 좁은 칸이 한 행에 줄지어 있거나(일정표)
  //      배경색이 있어도 같은 열에 흰 바탕의 채울 칸이 있는 칸(총계·소계 행)
  let added = false;
  for (const info of cellInfo.values()) {
    const { table: t, cell: c } = info;
    if (info.kind !== null || excluded.has(t.number) || guideTables.has(t.number) || !isBlankCell(info.paras)) continue;
    const tiny = isTiny(c);
    if (!tiny && isWhite(c.fill)) continue;
    if (!named(t, c, 'left') || !named(t, c, 'up')) continue;
    let ok: boolean;
    if (tiny) {
      // 일정표 칸: 좁기만 하거나 낮기만 하고(둘 다 작은 칸은 꾸밈 격자), 열 머리글 칸과 칸 경계가 같으며, 같은 행에 줄지어 있고, 색칠된 칸(이미 그린 막대)이 섞이지 않은 행
      const narrow = c.width !== undefined && c.width < NARROW_CELL;
      const low = c.height !== undefined && c.height < LOW_CELL;
      const row = t.cells.filter((x) => x.row === c.row && x.rowSpan === c.rowSpan && isTiny(x));
      let head = step(t, c, 'up');
      while (head !== null && (infoOf(head).kind !== null || infoOf(head).spacer)) head = step(t, head, 'up');
      ok =
        narrow !== low &&
        head !== null &&
        head.col === c.col &&
        head.colSpan === c.colSpan &&
        row.every((x) => isWhite(x.fill)) &&
        row.filter((x) => isBlankCell(infoOf(x).paras) || infoOf(x).kind !== null).length >= SERIES_MIN;
    } else ok = t.cells.some((y) => y !== c && y.col === c.col && y.colSpan === c.colSpan && isWhite(y.fill) && infoOf(y).kind !== null);
    if (!ok) continue;
    info.kind = 'empty';
    info.spacer = false;
    added = true;
  }
  if (added) markLabels();
  // 자료 표: 자료 값 칸이 빈 칸 후보보다 많으면 이미 채워진 표다. 그 표의 빈 칸·글머리 후보는 빈자리일 뿐 채울 곳이 아니다(예시·누름틀·형식은 그대로 둔다).
  for (const t of facts.tables) {
    const infos = t.cells.map(infoOf);
    const data = infos.filter((i) => i.data).length;
    // 넓고 높은 빈 칸(사진·글을 넣을 큰 상자)은 자료 표 안에 있어도 채울 곳이다
    const big = (i: CellInfo): boolean => (i.cell.width ?? 0) >= IMAGE_MIN_WIDTH && (i.cell.height ?? 0) >= BIG_CELL_HEIGHT;
    const blanks = infos.filter((i) => (i.kind === 'empty' || i.kind === 'bullet') && !i.paras.some((p) => roleOf(p) === 'input') && !big(i));
    if (data >= 2 && data >= blanks.length) for (const i of blanks) i.kind = null;
  }

  // ⑥ 되풀이 행: 이름 칸이 없고 칸 모양(덮는 칸들의 열·너비)이 같은 행이 둘 이상 이어진 곳
  const repeated = new Map<number, Set<number>>(); // 표 번호 → 행(0부터)
  for (const t of facts.tables) {
    if (t.cols < 2 || excluded.has(t.number)) continue;
    const shape = (r: number): string =>
      t.cells
        .filter((x) => x.row <= r && r < x.row + x.rowSpan)
        .sort((a, b) => a.col - b.col)
        .map((x) => `${x.col}:${x.colSpan}`)
        .join(',');
    const eligible = (r: number): boolean => {
      const starting = t.cells.filter((x) => x.row === r).map(infoOf);
      return starting.length > 0 && starting.every((i) => !i.label) && starting.some((i) => i.kind !== null);
    };
    const rows = new Set<number>();
    let r = 0;
    while (r < t.rows) {
      if (!eligible(r)) {
        r++;
        continue;
      }
      let end = r + 1;
      while (end < t.rows && eligible(end) && shape(end) === shape(r)) end++;
      if (end - r >= 2) for (let k = r; k < end; k++) rows.add(k);
      r = end;
    }
    if (rows.size > 0) repeated.set(t.number, rows);
  }

  // ⑦ 칸마다 채울 곳 확정(이름이 없는 빈 칸은 뺀다. 한 칸짜리 표와 누름틀은 예외)
  /** 이 문단들(과 그 안에 놓인 안내 표)의 작성요령 순번 */
  const localGuides = (ps: FormParagraph[]): number[] => {
    const out: number[] = [];
    const visit = (list: FormParagraph[]): void => {
      for (const p of list) {
        for (const g of guideOf.get(p.index) ?? []) if (!out.includes(g)) out.push(g);
        for (const n of p.tables) {
          const inner = tables.get(n);
          if (inner && guideTables.has(n)) visit(inner.cells.flatMap((c) => parasOf(c.paragraphs)));
        }
      }
    };
    visit(ps);
    return out;
  };
  const guideText = (gs: number[]): string => gs.map((g) => (guideTexts[g] as { lines: string[] }).lines.join(' ')).join(' ');
  interface Pending {
    first: number;
    kind: FormFieldKind;
    label: string;
    current: string;
    paragraphs: number[];
    place: Pick<FormField, 'cell' | 'area'>;
    local: number[];
    row?: FormField['row'];
    keep?: string;
    cellGuides?: number[];
  }
  const pending: Pending[] = [];
  /** 채울 곳에 딸린 작성요령(앞 작성요령으로 퍼뜨리지 않는다) */
  const ownedGuides = new Set<number>();
  for (const info of cellInfo.values()) {
    if (!info.kind) continue;
    const { table: t, cell: c } = info;
    // 작성요령만 든 칸은 왼쪽 이름, 또는 표 너비 전체를 덮지 않는 칸이면 위쪽 이름이 있어야 한다(표 끝의 전체 너비 참고 줄은 채울 곳이 아니다).
    const label = info.guideOnly ? (c.colSpan >= t.cols ? joinLabels(walk(t, c, 'left')) : labelOf(t, c)) : labelOf(t, c);
    const ofRole = (r: Role): FormParagraph[] => info.paras.filter((p) => roleOf(p) === r);
    const inputs = ofRole('input');
    if (info.kind === 'empty' && inputs.length === 0 && label === '' && (info.guideOnly || !(t.rows === 1 && t.cols === 1))) continue;
    const local = localGuides(info.paras);
    const examples = ofRole('example');
    let kind: FormFieldKind = info.kind;
    let chosen: FormParagraph[];
    if (kind === 'example') {
      chosen = examples;
      if (examples.every((p) => isPlaceholderPhrase(p.text) && asksImage(p.text))) kind = 'image';
    } else if (kind === 'bullet') {
      chosen = ofRole('bullet');
    } else if (kind === 'format' || kind === 'check') {
      chosen = ofRole(kind);
      if (kind === 'check') chosen = info.paras.filter((p) => roleOf(p) === 'check' || roleOf(p) === 'format');
    } else {
      const roomy = c.width === undefined || c.width >= IMAGE_MIN_WIDTH;
      if (roomy && (IMAGE_WORDS.test(label.replace(/[(（][^()（）]*[)）]/gu, '')) || asksImage(guideText(local)))) kind = 'image';
      chosen = inputs.length > 0 ? inputs : ofRole('empty');
      if (chosen.length === 0) chosen = ofRole('host');
    }
    if (chosen.length === 0) chosen = info.paras;
    if (chosen.length === 0) continue;
    for (const g of local) ownedGuides.add(g);
    const first = chosen[0] as FormParagraph;
    const rows = repeated.get(t.number);
    // 채울 때 남겨 둘 앞 글(글머리 줄, 또는 한 줄짜리 예시의 글머리와 공백)과, 이 칸에 든 이 칸의 작성요령 문단(채울 때 함께 지울 수 있다)
    const keep = kind === 'bullet' ? first.text.trimStart() : kind === 'example' && chosen.length === 1 ? bulletLead(first.text) : '';
    const cellGuides = info.paras.filter((p) => roleOf(p) === 'guide' && (guideOf.get(p.index) ?? []).some((g) => local.includes(g))).map((p) => p.index);
    const written = examples.length > 0 || kind === 'bullet' || kind === 'format' || kind === 'check';
    pending.push({
      first: Math.min(...info.paras.map((p) => p.index)),
      kind,
      label,
      current: written ? chosen.map((p) => p.text.trim()).join('\n') : '',
      paragraphs: chosen.map((p) => p.index),
      place: first.cell ? { cell: first.cell } : first.area ? { area: first.area } : {},
      local,
      ...(rows?.has(c.row) ? { row: { table: t.number, row: c.row + 1 } } : {}),
      ...(keep ? { keep } : {}),
      ...(cellGuides.length > 0 ? { cellGuides } : {}),
    });
  }

  // 본문처럼 흐르는 곳: 본문, 그리고 쪽을 감싼 큰 칸(한 열짜리 표의 칸 가운데 채울 곳 후보가 아닌 칸)
  const flows: FormParagraph[][] = [paras.filter((p) => p.place === 'body')];
  const frameCell = new Set<FormTableCell>();
  for (const t of facts.tables) {
    if (excluded.has(t.number) || guideTables.has(t.number)) continue;
    for (const c of t.cells) if (frameShape(t, c) && infoOf(c).kind === null) {
      frameCell.add(c);
      flows.push(parasOf(c.paragraphs));
    }
  }
  // 목차: 큰 칸 안에 "목차" 제목이 있으면 그 칸 전체, 본문에서는 끝에 탭·점선과 쪽 번호가 붙은 줄. 제목·서술형 자리로 보지 않는다.
  const tocParas = new Set<number>();
  const isTocTitle = (p: FormParagraph): boolean => {
    const s = squash(p.text);
    return s.length <= 20 && TOC_WORDS.test(s);
  };
  const hostLine = new Map<number, number>(); // 표 번호 → 그 표를 품은 문단의 위치(paras 안)
  paras.forEach((p, k) => p.tables.forEach((n) => hostLine.set(n, k)));
  /** 큰 칸 바로 앞(빈 줄 건너)의 제목이 "목차"인가 */
  const tocBefore = (list: FormParagraph[]): boolean => {
    const at = list[0] ? cellOfPara.get(list[0].index) : undefined;
    let k = at ? hostLine.get(at.table.number) : undefined;
    if (k === undefined) return false;
    const host = paras[k] as FormParagraph;
    if (host.text.trim() !== '') return isTocTitle(host) || (squash(host.text).length <= 30 && TOC_WORDS.test(host.text));
    for (k--; k >= 0 && isBlankLine(paras[k] as FormParagraph); k--);
    const prev = paras[k];
    return prev !== undefined && prev.place === host.place && squash(prev.text).length <= 30 && TOC_WORDS.test(prev.text);
  };
  for (const list of flows.slice(1)) if (list.some(isTocTitle) || tocBefore(list)) list.forEach((p) => tocParas.add(p.index));
  for (const p of flows[0] as FormParagraph[]) if (TOC_ENTRY.test(p.text)) tocParas.add(p.index);
  const inFrame = (p: FormParagraph): boolean => {
    const at = cellOfPara.get(p.index);
    return at !== undefined && frameCell.has(at.cell);
  };

  // 본문(과 글상자, 큰 칸)의 줄: 글머리만 있는 줄, 예시 글, 빈 누름틀, 형식 줄, 고르는 줄
  for (const p of paras) {
    if (p.place === 'area' && p.area?.kind !== 'textbox') continue;
    if ((p.place === 'cell' || cellOfPara.has(p.index)) && !inFrame(p)) continue;
    const r = roleOf(p);
    if (r !== 'bullet' && r !== 'example' && r !== 'input' && r !== 'format' && r !== 'check') continue;
    const local = localGuides([p]);
    for (const g of local) ownedGuides.add(g);
    let kind: FormFieldKind = r === 'input' ? 'empty' : r;
    if ((kind === 'empty' || kind === 'example') && (asksImage(p.text) || asksImage(guideText(local)))) kind = 'image';
    // 줄의 이름: 누름틀이나 쌍점 앞에 적힌 글("회사명 :", "가. 주관기관명:", "□ 사 업 명 :"). 앞의 번호·글머리는 뗀다.
    let label = '';
    if (r === 'input') label = cleanLabel(p.text.replace(/[:：]\s*$/u, ''));
    else if ((r === 'format' || r === 'check') && /[:：]/u.test(p.text)) {
      const head = squash((p.text.split(/[:：]/u)[0] as string).replace(/^[\s\p{Co}]*(?:[(（]?[0-9가-힣]{1,2}[.)）]|[①-⑳]|[^\p{L}\p{N}\s(（]|ㅇ(?=\s))\s*/u, ''));
      if (head.length > 0 && head.length <= MAX_LABEL) label = cleanLabel(head);
    } else if (r === 'format' && isSignatureLine(p.text)) {
      // 서명 줄은 서명 표시 앞의 글이 이름이다("성    명        (인)")
      label = cleanLabel(p.text.replace(TRAILING_NOTE, ''));
    } else if (r === 'example') {
      // 보기 값이 든 줄은 쌍점 앞의 짧은 이름("2. 교부신청액 : 금4,000,000원")
      label = cleanLabel(colonName((/^[^:：]*[:：]/u.exec(p.text) ?? [''])[0]) ?? '');
    }
    // 남겨 둘 앞 글: 글머리 줄은 글머리와 공백, "검정 이름·글머리 + 회색 값" 줄은 회색 값 앞까지, 그 밖의 예시는 글머리까지
    const grayAt = kind === 'example' ? grayValueStart(p) : null;
    const keep = kind === 'bullet' ? p.text.trimStart() : grayAt !== null ? p.text.slice(0, grayAt).trimStart() : kind === 'example' ? bulletLead(p.text) : '';
    pending.push({ first: p.index, kind, label, current: r === 'input' ? '' : p.text.trim(), paragraphs: [p.index], place: p.cell ? { cell: p.cell } : p.area ? { area: p.area } : {}, local, ...(keep ? { keep } : {}) });
  }

  // 서술형 자리: 제목 줄 바로 아래의 이어진 빈 문단
  const hostOf = (p: FormParagraph): boolean => p.text.trim() === '' && p.tables.length > 0 && p.pictures === 0;
  const isGuideItem = (p: FormParagraph): boolean => roleOf(p) === 'guide' || (hostOf(p) && p.tables.every((n) => guideTables.has(n)));
  /** 제목 막대(한 행짜리 표에 제목 하나만 있고 채울 칸이 없는 표)의 제목 문단 */
  const titleBar = (n: number): FormParagraph | null => {
    const t = tables.get(n);
    if (!t || t.rows !== 1 || guideTables.has(n) || excluded.has(n) || t.cells.some((c) => infoOf(c).kind !== null)) return null;
    const filled = t.cells.flatMap((c) => parasOf(c.paragraphs)).filter((p) => p.text.trim() !== '');
    return filled.length === 1 && roleOf(filled[0] as FormParagraph) === 'heading' ? (filled[0] as FormParagraph) : null;
  };
  const titleOf = (p: FormParagraph): { para: FormParagraph; marker: string } | null => {
    if (hostOf(p)) {
      const bar = p.tables.length === 1 ? titleBar(p.tables[0] as number) : null;
      return bar ? { para: bar, marker: titleMarker(bar.text) ?? '제목' } : null;
    }
    const r = roleOf(p);
    if ((r !== 'heading' && r !== 'text') || tocParas.has(p.index)) return null;
    const m = titleMarker(p.text);
    return m ? { para: p, marker: m } : r === 'heading' ? { para: p, marker: '제목' } : null;
  };
  // 제목 단계: 번호 갈래가 처음 나온 순서. 앞서 나온 갈래면 그 단계로 돌아가고, 처음 나온 갈래면 한 단계 아래다.
  const titles = flows.flatMap((list) => list.flatMap((p) => (titleOf(p) ? [{ index: p.index, marker: (titleOf(p) as { marker: string }).marker }] : [])));
  titles.sort((a, b) => a.index - b.index);
  const stackAfter = new Map<number, string[]>();
  let stack: string[] = [];
  for (const { index, marker } of titles) {
    const k = stack.indexOf(marker);
    stack = k >= 0 ? stack.slice(0, k + 1) : [...stack, marker];
    stackAfter.set(index, stack);
  }
  /** 표(안의 표 포함)에 채울 칸이 있는가 */
  const hasField = (n: number): boolean => {
    const t = tables.get(n);
    return t !== undefined && t.cells.some((c) => infoOf(c).kind !== null || parasOf(c.paragraphs).some((q) => q.tables.some(hasField)));
  };
  /** 제목 바로 아래(안내 건너)가 빈 줄인가 */
  const blankUnder = (list: FormParagraph[], i: number): boolean => {
    let j = i + 1;
    while (j < list.length && isGuideItem(list[j] as FormParagraph)) j++;
    return j < list.length && isBlankLine(list[j] as FormParagraph);
  };
  /**
   * 바로 앞 줄이 보통 글이거나, 바로 앞 같은 단계 제목(형제)부터 이 제목 앞까지 빈 줄을 품은 제목도 채울 칸이 있는 표도 없으면, 제목들이 글이나 목록으로 채워진
   * 보통 문서다. 그 마지막 제목 아래 빈 줄은 다음 장과의 간격이다("가. … 나. … 다. …" 뒤의 빈 줄).
   */
  const plainList = (list: FormParagraph[], i: number): boolean => {
    const me = stackAfter.get((list[i] as FormParagraph).index) ?? [];
    const before = list[i - 1];
    if (before && roleOf(before) === 'text' && !titleOf(before)) return true; // 바로 앞이 보통 글 줄이면 글 속 항목이다
    for (let k = i - 1; k >= 0; k--) {
      const t = titleOf(list[k] as FormParagraph);
      if (!t) continue;
      const st = stackAfter.get((list[k] as FormParagraph).index) ?? [];
      if (st.length < me.length) return false; // 윗단계 제목까지 형제가 없다(첫 항목)
      if (st.length === me.length && t.marker === me[me.length - 1]) {
        for (let x = k; x < i; x++) {
          const q = list[x] as FormParagraph;
          if ((titleOf(q) && blankUnder(list, x)) || q.tables.some(hasField)) return false;
        }
        return true;
      }
    }
    return false;
  };
  for (const list of flows) {
    for (let i = 0; i < list.length; i++) {
      const head = list[i] as FormParagraph;
      const title = titleOf(head);
      if (!title) continue;
      if (plainList(list, i)) continue;
      let j = i + 1;
      const between: FormParagraph[] = [];
      while (j < list.length && isGuideItem(list[j] as FormParagraph)) between.push(list[j++] as FormParagraph);
      const run: FormParagraph[] = [];
      while (j < list.length && isBlankLine(list[j] as FormParagraph)) run.push(list[j++] as FormParagraph);
      if (run.length === 0) continue;
      if (j < list.length) {
        const next = titleOf(list[j] as FormParagraph);
        // 다음이 제목이 아니면(본문 글·표) 간격용 빈 줄이고, 아랫단계 제목이면 이 제목은 묶음 제목이다.
        if (!next || !(stackAfter.get(head.index) ?? []).includes(next.marker)) continue;
      }
      const local = localGuides(between);
      for (const g of local) ownedGuides.add(g);
      const first = run[0] as FormParagraph;
      // 쪽을 감싼 큰 칸 안이면 제목과 빈 줄 사이의 작성요령은 같은 칸에 있다(채울 때 함께 지울 수 있다).
      const frame = cellOfPara.get(first.index)?.cell;
      const cellGuides = frame ? between.filter((p) => roleOf(p) === 'guide' && cellOfPara.get(p.index)?.cell === frame).map((p) => p.index) : [];
      pending.push({ ...(cellGuides.length > 0 ? { cellGuides } : {}), first: first.index, kind: 'narrative', label: cleanLabel(title.para.text), current: '', paragraphs: run.map((p) => p.index), place: first.cell ? { cell: first.cell } : {}, local });
    }
  }
  pending.sort((a, b) => a.first - b.first);

  // 표 바로 뒤의 안내 상자: 흐르는 곳에서 바로 앞(빈 줄 건너)이 표이면 그 표(안의 표 포함)의 채울 곳에 붙인다.
  const childTables = new Map<number, number[]>();
  for (const t of facts.tables) {
    const parent = cellOfPara.get(t.paragraph)?.table.number;
    if (parent !== undefined) childTables.set(parent, [...(childTables.get(parent) ?? []), t.number]);
  }
  const under = (n: number, out = new Set<number>()): Set<number> => {
    out.add(n);
    for (const k of childTables.get(n) ?? []) under(k, out);
    return out;
  };
  /** 안내 상자 표 번호 → 그 상자가 붙을 앞 표(들) */
  const boxAfterTable = new Map<number, Set<number>>();
  for (const list of flows) {
    for (let i = 0; i < list.length; i++) {
      const p = list[i] as FormParagraph;
      if (!hostOf(p) || !p.tables.every((n) => guideTables.has(n))) continue;
      let k = i - 1;
      while (k >= 0 && isBlankLine(list[k] as FormParagraph)) k--;
      const before = list[k];
      if (!before || !hostOf(before) || before.tables.some((n) => guideTables.has(n))) continue;
      const set = new Set<number>();
      for (const n of before.tables) under(n, set);
      for (const n of p.tables) boxAfterTable.set(n, set);
    }
  }

  // ⑧ 문서 순서로 걸으며 큰 제목과 앞 작성요령을 정하고, id 를 붙인다.
  const sectionAt = new Map<number, string | undefined>();
  const fieldsAt = new Map<number, Pending[]>();
  for (const f of pending) fieldsAt.set(f.first, [...(fieldsAt.get(f.first) ?? []), f]);
  const fields: FormField[] = [];
  let section: string | undefined;
  let ambient: number[] = [];
  let fieldSinceAmbient = true;
  const seenGuide = new Set<number>();
  const flowing = (p: FormParagraph): boolean => p.place === 'body' || inFrame(p);
  for (const p of paras) {
    const r = roleOf(p);
    const inExcluded = inExcludedTable(p);
    if (r === 'heading' && !inExcluded && !inGuideTable(p) && !tocParas.has(p.index)) {
      section = cleanLabel(p.text);
      ambient = [];
      fieldSinceAmbient = true;
    } else if (flowing(p) && titleOf(p) && !hostOf(p)) {
      // 작은 제목 줄("1)", "(1)")도 앞 작성요령이 퍼지는 범위를 끊는다.
      ambient = [];
      fieldSinceAmbient = true;
    }
    sectionAt.set(p.index, section);
    for (const g of guideOf.get(p.index) ?? []) {
      if (seenGuide.has(g)) continue;
      seenGuide.add(g);
      const at = cellOfPara.get(p.index);
      if (ownedGuides.has(g) || inExcluded) continue;
      if (at !== undefined && boxAfterTable.has(at.table.number)) {
        const set = boxAfterTable.get(at.table.number) as Set<number>;
        const id = `g${g + 1}`;
        let attached = false;
        for (const f of fields) {
          if (!f.cell || !set.has(f.cell.table) || f.guides.includes(id)) continue;
          f.guides = [...f.guides, id].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
          attached = true;
        }
        if (attached) continue;
      }
      const hostFlowing = (() => {
        if (!at || !guideTables.has(at.table.number)) return false;
        const host = byIndex.get(at.table.paragraph);
        return host !== undefined && flowing(host);
      })();
      // 작성요령 표(안내 상자가 아닌 제목 달린 표)는 어디에도 잇지 않는다.
      const titledGuideTable = at !== undefined && guideTables.has(at.table.number) && (at.table.rows > 1 || at.table.cols > 1);
      if ((flowing(p) || hostFlowing) && !titledGuideTable) {
        if (fieldSinceAmbient) ambient = [];
        ambient.push(g);
        fieldSinceAmbient = false;
      }
    }
    for (const f of fieldsAt.get(p.index) ?? []) {
      const numbers = [...new Set([...f.local, ...ambient])].sort((a, b) => a - b);
      const guides = numbers.map((n) => `g${n + 1}`);
      const mark = f.kind === 'check' ? boxMark(f.current, numbers.map((n) => guideTexts[n]?.lines.join('\n') ?? '')) : null;
      fields.push({
        id: `f${fields.length + 1}`,
        kind: f.kind,
        label: f.label,
        ...(section ? { section } : {}),
        current: f.current,
        paragraphs: f.paragraphs,
        ...f.place,
        ...(f.keep ? { keep: f.keep } : {}),
        ...(mark ? { mark } : {}),
        guides,
        ...(f.cellGuides ? { cellGuides: f.cellGuides } : {}),
        ...(f.row ? { row: f.row } : {}),
      });
      fieldSinceAmbient = true;
    }
  }

  // 같은 표(표가 아니면 같은 큰 제목) 안에서 이름이 같은 채울 곳: 몇 번째인지와 모두 몇 곳인지(되풀이 행은 행 번호가 있어 뺀다)
  const groups = new Map<string, FormField[]>();
  for (const f of fields) {
    if (f.label === '' || f.row) continue;
    const key = `${f.cell ? `t${f.cell.table}` : `s${f.section ?? ''}`}|${f.label}`;
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  for (const list of groups.values()) if (list.length > 1) list.forEach((f, i) => (f.same = { index: i + 1, count: list.length }));

  const guides: FormGuide[] = guideTexts.map((g, n) => {
    const sec = sectionAt.get(g.paragraphs[0] as number);
    return { id: `g${n + 1}`, text: g.lines.join('\n'), paragraphs: g.paragraphs, ...(sec ? { section: sec } : {}) };
  });

  // ⑨ 규격: 작성요령의 문장과, 채울 곳이 아닌 일반 문장(숫자 기준이 확실한 것만)
  const sources: RuleSource[] = [];
  for (const p of paras) {
    const r = roleOf(p);
    if (inExcludedTable(p)) continue;
    if (p.place === 'area' && p.area?.kind !== 'textbox') continue;
    // 제목·글 줄 뒤에 붙은 작성요령("□ 사업개요(총괄)      ※ 반드시 1매(Page)로 작성")은 ※ 뒤 글만 작성요령으로 읽는다.
    const tail = r === 'guide' ? null : /\s[※☞]\s*\S/u.exec(p.text);
    const head = tail ? p.text.slice(0, tail.index) : p.text;
    if (r === 'guide') sources.push({ index: p.index, text: p.text, guide: true, section: sectionAt.get(p.index) });
    else if (r === 'text') sources.push({ index: p.index, text: head, guide: false, section: sectionAt.get(p.index) });
    if (tail) sources.push({ index: p.index, text: p.text.slice(tail.index + 1), guide: true, section: sectionAt.get(p.index) });
  }
  const rules: FormRule[] = readRules(sources).map((r, n) => ({ id: `r${n + 1}`, ...r }));

  return { fields, guides, rules, ...(facts.pageCount !== undefined ? { pageCount: facts.pageCount } : {}) };
}
