/**
 * The notes of a Microsoft Teams invitation as Outlook writes them in HTML (STYLED-DESCRIPTION, from
 * Stalwart 1.3 kept for events written over EWS, MAPI or ActiveSync): the link to join, meeting ID
 * and passcode, the dial-in numbers in a table, the organisation's logo from Microsoft's servers.
 * Built after a real invitation, with the test data's addresses and made-up IDs.
 */
const join =
  "https://teams.microsoft.com/l/meetup-join/19%3ameeting_ZmQ2YjVkNDAtOGM4Ny00Yjk0LWE5NjAtNzJmZjBkYjM2OTk1%40thread.v2/0?context=%7b%22Tid%22%3a%2272f988bf-0000-4000-8000-2d7cd011db47%22%2c%22Oid%22%3a%22b0a1c2d3-0000-4000-8000-000000000001%22%7d";

export const teamsInvitationHtml = `<html><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"></head><body>
<div style="max-width:1024px">
<div style="margin-bottom:24px;overflow:hidden;white-space:nowrap;color:#616161">________________________________________________________________________________</div>
<div style="margin-bottom:12px"><span style="font-size:24px;font-weight:700;margin-right:12px;color:#242424">Microsoft Teams</span><a id="meet_invite_block.action.help" href="https://aka.ms/JoinTeamsMeeting?omkt=de-DE" style="font-size:14px;text-decoration:underline;color:#5b5fc7">Benötigen Sie Hilfe?</a></div>
<div style="margin-bottom:6px"><a id="meet_invite_block.action.join_link" class="me-email-headline" href="${join}" title="Besprechung jetzt beitreten" target="_blank" style="font-size:20px;font-weight:700;text-decoration:underline;color:#5b5fc7">Besprechung jetzt beitreten</a></div>
<div style="margin-bottom:6px"><span style="font-size:14px;color:#616161">Besprechungs-ID: </span><span style="font-size:14px;color:#242424">385 216 904 117</span></div>
<div style="margin-bottom:24px"><span style="font-size:14px;color:#616161">Kennung: </span><span style="font-size:14px;color:#242424">Xa7Lq2</span></div>
<div style="margin-bottom:24px;max-width:532px;height:1px;background-color:#e0e0e0"></div>
<div style="margin-bottom:12px"><span style="font-size:16px;font-weight:600;color:#242424">Einwahl per Telefon</span></div>
<table role="presentation" cellpadding="0" cellspacing="0" style="font-size:14px;color:#242424">
<tr><td style="padding-right:12px"><a href="tel:+4969365052323,,481729356#" style="color:#5b5fc7">+49 69 365052323,,481729356#</a></td><td style="color:#616161">Deutschland, Frankfurt am Main</td></tr>
<tr><td style="padding-right:12px"><a href="tel:+4930994044777,,481729356#" style="color:#5b5fc7">+49 30 994044777,,481729356#</a></td><td style="color:#616161">Deutschland, Berlin</td></tr>
</table>
<div style="margin:12px 0 6px"><span style="font-size:14px;color:#616161">Telefonkonferenz-ID: </span><span style="font-size:14px;color:#242424">481 729 356#</span></div>
<div style="margin-bottom:24px"><a href="https://dialin.teams.microsoft.com/9f2c1a7e-0000-4000-8000-5d3e1b2a4c6f?id=481729356" style="font-size:14px;text-decoration:underline;color:#5b5fc7">Lokale Nummer finden</a></div>
<div style="margin-bottom:24px;max-width:532px;height:1px;background-color:#e0e0e0"></div>
<div style="margin-bottom:24px"><img src="https://statics.teams.cdn.office.net/evergreen-assets/safelinks/2/atp-safelinks.png" alt="Keller Elektro" width="120" height="32"></div>
<div style="margin-bottom:24px;font-size:12px;color:#616161">Für Organisatoren: <a href="https://teams.microsoft.com/meetingOptions/?organizerId=b0a1c2d3-0000-4000-8000-000000000001&amp;tenantId=72f988bf-0000-4000-8000-2d7cd011db47&amp;threadId=19_meeting_ZmQ2YjVkNDAtOGM4Ny00Yjk0LWE5NjAtNzJmZjBkYjM2OTk1@thread.v2&amp;messageId=0&amp;language=de-DE" style="color:#5b5fc7">Besprechungsoptionen</a> | <a href="https://dialin.teams.microsoft.com/usp/pstnconferencing" style="color:#5b5fc7">Einwahl-PIN zurücksetzen</a></div>
<div style="margin-bottom:24px;overflow:hidden;white-space:nowrap;color:#616161">________________________________________________________________________________</div>
</div>
</body></html>`;

/** The link to join, for the tests. */
export const teamsJoinLink = join;
