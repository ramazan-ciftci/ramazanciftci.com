// Professional experience shown on /about. Add entries here and the timeline appears.
//
// Rules for this file:
//  - Only real roles. Nothing is shown unless it is listed here.
//  - Describe employers by type and scale (for example "Large e-commerce marketplace"), not by confidential detail.
//  - No customer names, internal system names, hostnames, ticket numbers or non-public metrics.
//  - Put numbers here only if they are public or you are free to publish them.
export interface Experience {
  /** Job title as you would write it on a CV. */
  role: string;
  /** Employer described by type, or the company name if you are happy to publish it. */
  organization: string;
  /** Free text such as "2021 to 2024" or "2024 to present". */
  period: string;
  /** What you owned, in two to four short, factual points. */
  highlights: string[];
  /** Short list of technologies or domains for this role. */
  focus?: string[];
}

export const EXPERIENCE: Experience[] = [
  // {
  //   role: 'Senior Database Engineer',
  //   organization: 'Large e-commerce platform',
  //   period: '2021 to present',
  //   highlights: [
  //     'Operated PostgreSQL clusters with automatic failover and tested disaster recovery.',
  //     'Automated routine database operations with Ansible.',
  //   ],
  //   focus: ['PostgreSQL', 'Patroni', 'Ansible'],
  // },
];
