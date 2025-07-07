import {
    Component,
    OnInit,
    Input,
    Output,
    EventEmitter,
    HostBinding,
    Inject,
    ChangeDetectorRef,
    ElementRef,
    OnDestroy,
    OnChanges,
    NgZone
} from '@angular/core';
import { empty, EMPTY, merge, NEVER, of, Subject, timer } from 'rxjs';
import { takeUntil, skip, debounceTime, switchMap, take } from 'rxjs/operators';
import { GanttGroupInternal } from '../../class/group';
import { GanttItemInternal } from './../../class/item';
import { GanttLineClickEvent } from '../../class/event';
import { GanttDragContainer } from '../../gantt-drag-container';
import { GANTT_UPPER_TOKEN, GanttUpper } from '../../gantt-upper';
import { GanttLinkItem, LinkInternal, LinkColors, GanttLinkType } from '../../class/link';
import { GanttItemType } from '../../class';
import { GanttLinkLine } from './lines/line';
import { createLineGenerator } from './lines/factory';

@Component({
    selector: 'gantt-links-overlay',
    templateUrl: './links.component.html',
    imports: []
})
export class GanttLinksComponent implements OnInit, OnChanges, OnDestroy {
    // @Input() groups: GanttGroupInternal[] = [];

    // @Input() items: GanttItemInternal[] = [];

    @Input() flatItems: (GanttGroupInternal | GanttItemInternal)[] = [];

    @Output() lineClick = new EventEmitter<GanttLineClickEvent>();

    public links: LinkInternal[] = [];

    public ganttLinkTypes = GanttLinkType;

    public showArrow = false;

    private linkItems: GanttLinkItem[] = [];

    private firstChange = true;

    private linkLine: GanttLinkLine;

    private unsubscribe$ = new Subject<void>();

    @HostBinding('class.gantt-links-overlay') ganttLinksOverlay = true;

    constructor(
        @Inject(GANTT_UPPER_TOKEN) public ganttUpper: GanttUpper,
        private cdr: ChangeDetectorRef,
        private elementRef: ElementRef,
        private ganttDragContainer: GanttDragContainer,
        private ngZone: NgZone
    ) {}

    ngOnInit() {
        this.linkLine = createLineGenerator(this.ganttUpper.linkOptions.lineType, this.ganttUpper);

        this.showArrow = this.ganttUpper.linkOptions.showArrow;
        // this.buildLinks();
        this.firstChange = false;

        this.buildLinks();

        this.ganttDragContainer.dragStarted.pipe(takeUntil(this.unsubscribe$)).subscribe(() => {
            this.elementRef.nativeElement.style.visibility = 'hidden';
        });

        merge(
            this.ganttUpper.viewChange,
            this.ganttUpper.expandChange,
            this.ganttUpper.view.start$,
            this.ganttUpper.dragEnded,
            this.ganttUpper.linkDragEnded,
            this.ngZone.onStable.pipe(take(1)).pipe(switchMap(() => this.ganttUpper.table?.dragDropped || EMPTY))
        )
            .pipe(skip(1), debounceTime(0), takeUntil(this.unsubscribe$))
            .subscribe(() => {
                this.elementRef.nativeElement.style.visibility = 'visible';
                this.buildLinks();
                this.cdr.detectChanges();
            });
    }

    ngOnChanges() {
        if (!this.firstChange) {
            this.buildLinks();
        }
    }

    private computeItemPosition() {
        const lineHeight = this.ganttUpper.styles.lineHeight;
        const barHeight = this.ganttUpper.styles.barHeight;
        this.linkItems = [];
        // if (this.groups.length > 0) {
        //     let itemNum = 0;
        //     let groupNum = 0;
        //     this.groups.forEach((group) => {
        //         groupNum++;
        //         if (group.expanded) {
        //             const items = recursiveItems(group.items);
        //             items.forEach((item, itemIndex) => {
        //                 const y = (groupNum + itemNum + itemIndex) * lineHeight + item.refs.y + barHeight / 2;
        //                 this.linkItems.push({
        //                     ...item,
        //                     before: {
        //                         x: item.refs.x,
        //                         y
        //                     },
        //                     after: {
        //                         x: item.refs.x + item.refs.width,
        //                         y
        //                     }
        //                 });
        //             });
        //             itemNum += items.length;
        //         }
        //     });
        // } else {
        //     const items = recursiveItems(this.items);
        //     items.forEach((item, itemIndex) => {
        //         const y = itemIndex * lineHeight + item.refs.y + barHeight / 2;
        //         this.linkItems.push({
        //             ...item,
        //             before: {
        //                 x: item.refs.x,
        //                 y
        //             },
        //             after: {
        //                 x: item.refs.x + item.refs.width,
        //                 y
        //             }
        //         });
        //     });
        // }

        this.flatItems.forEach((item, itemIndex) => {
            if (!item.hasOwnProperty('items')) {
                const ganttItem = item as GanttItemInternal;
                if (ganttItem.refs) {
                    const y = itemIndex * lineHeight + ganttItem.refs.y + barHeight / 2;
                    const isMilestone = ganttItem.origin.type === GanttItemType.milestone || !ganttItem.end;

                    let beforeX: number;
                    let afterX: number;

                    if (isMilestone) {
                        // Für Meilensteine beide Positionen in der Mitte
                        const centerX = ganttItem.refs.x + ganttItem.refs.width / 2;
                        beforeX = centerX;
                        afterX = centerX;
                    } else {
                        // Für normale Tasks: links und rechts
                        beforeX = ganttItem.refs.x;
                        afterX = ganttItem.refs.x + ganttItem.refs.width;
                    }

                    this.linkItems.push({
                        ...ganttItem,
                        before: {
                            x: beforeX,
                            y
                        },
                        after: {
                            x: afterX,
                            y
                        }
                    });
                }
            }
        });
    }

    buildLinks() {
        this.computeItemPosition();
        this.links = [];
        this.linkItems.forEach((source) => {
            if (source.origin.start || source.origin.end) {
                source.links.forEach((link) => {
                    const target = this.linkItems.find((item) => item.id === link.link);
                    if (target && (target.origin.start || target.origin.end)) {
                        let defaultColor: string = LinkColors.default;
                        let activeColor: string = LinkColors.active;

                        // Helper function to safely get time, treating null/undefined as start time for milestones
                        const getTime = (date: any, fallbackDate: any) => {
                            return date && date.getTime
                                ? date.getTime()
                                : fallbackDate && fallbackDate.getTime
                                  ? fallbackDate.getTime()
                                  : 0;
                        };

                        if (link.type === GanttLinkType.ff && getTime(source.end, source.start) > getTime(target.end, target.start)) {
                            defaultColor = LinkColors.blocked;
                            activeColor = LinkColors.blocked;
                        } else if (
                            link.type === GanttLinkType.fs &&
                            getTime(source.end, source.start) > getTime(target.start, target.start)
                        ) {
                            defaultColor = LinkColors.blocked;
                            activeColor = LinkColors.blocked;
                        } else if (
                            link.type === GanttLinkType.sf &&
                            getTime(source.start, source.start) > getTime(target.end, target.start)
                        ) {
                            defaultColor = LinkColors.blocked;
                            activeColor = LinkColors.blocked;
                        } else if (
                            link.type === GanttLinkType.ss &&
                            getTime(source.start, source.start) > getTime(target.start, target.start)
                        ) {
                            defaultColor = LinkColors.blocked;
                            activeColor = LinkColors.blocked;
                        }

                        if (link.type === GanttLinkType.ff && getTime(source.end, source.start) > getTime(target.end, target.start)) {
                            defaultColor = LinkColors.blocked;
                            activeColor = LinkColors.blocked;
                        } else if (
                            link.type === GanttLinkType.fs &&
                            getTime(source.end, source.start) > getTime(target.start, target.start)
                        ) {
                            defaultColor = LinkColors.blocked;
                            activeColor = LinkColors.blocked;
                        } else if (
                            link.type === GanttLinkType.sf &&
                            getTime(source.start, source.start) > getTime(target.end, target.start)
                        ) {
                            defaultColor = LinkColors.blocked;
                            activeColor = LinkColors.blocked;
                        } else if (
                            link.type === GanttLinkType.ss &&
                            getTime(source.start, source.start) > getTime(target.start, target.start)
                        ) {
                            defaultColor = LinkColors.blocked;
                            activeColor = LinkColors.blocked;
                        } else if (link.color) {
                            if (typeof link.color === 'string') {
                                defaultColor = link.color;
                                activeColor = link.color;
                            } else {
                                defaultColor = link.color.default;
                                activeColor = link.color.active;
                            }
                        }

                        this.links.push({
                            path: this.linkLine.generatePath(source, target, link.type),
                            source: source.origin,
                            target: target.origin,
                            type: link.type,
                            color: defaultColor,
                            defaultColor,
                            activeColor
                        });
                    }
                });
            }
        });
    }

    trackBy(index: number) {
        return index;
    }

    onLineClick(event: MouseEvent, link: LinkInternal) {
        this.lineClick.emit({
            event,
            source: link.source,
            target: link.target
        });
    }

    mouseEnterPath(link: LinkInternal, index: number) {
        link.color = link.activeColor || link.defaultColor;
        if (index < this.links.length - 1) {
            this.links.splice(index, 1);
            this.links.push(link);
        }
    }

    mouseLeavePath(link: LinkInternal) {
        link.color = link.defaultColor;
    }

    ngOnDestroy() {
        this.unsubscribe$.next();
        this.unsubscribe$.complete();
    }
}
